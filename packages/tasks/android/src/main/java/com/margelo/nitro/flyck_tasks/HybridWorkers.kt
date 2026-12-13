package com.margelo.nitro.flyck_tasks

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.util.Log
import androidx.javascriptengine.EvaluationFailedException
import androidx.javascriptengine.IsolateTerminatedException
import androidx.javascriptengine.JavaScriptIsolate
import androidx.javascriptengine.JavaScriptSandbox
import androidx.javascriptengine.TerminationInfo
import com.google.common.util.concurrent.ListenableFuture
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callAndForget
import com.margelo.nitro.flyck.AppContext
import com.margelo.nitro.flyck.RuntimeListeners
import java.util.concurrent.ExecutionException
import java.util.concurrent.Executors
import org.json.JSONObject

private const val TAG = "FlyckWorkers"

/**
 * Isolated workers on Jetpack JavaScriptEngine: each worker is a V8 isolate in WebView's sandbox
 * process, so its JavaScript shares nothing with the app's Hermes runtime, runs off every app
 * thread, and only JSON text crosses over. Closing an isolate stops its running JavaScript, so
 * cancelling a running job or terminating a worker preempts it.
 *
 * All state lives on one executor; futures complete onto it and events go to the main Looper.
 */
internal object WorkerSandbox {
  val executor = Executors.newSingleThreadExecutor { runnable -> Thread(runnable, "flyck.workers") }
  private val main = Handler(Looper.getMainLooper())
  private val workers = HashMap<String, WorkerIsolate>()
  private var sandbox: JavaScriptSandbox? = null
  private var connecting: ListenableFuture<JavaScriptSandbox>? = null
  private val waiting = ArrayList<(Result<JavaScriptSandbox>) -> Unit>()
  @Volatile private var listener: ((WorkerEvent) -> Unit)? = null

  /** Why workers cannot run on this device, or null when they can (features are checked on connect). */
  fun unsupportedReason(): String? =
    if (JavaScriptSandbox.isSupported()) null
    else "This device's WebView has no JavaScript sandbox; update Android System WebView."

  fun setListener(next: (WorkerEvent) -> Unit) {
    listener = next
  }

  fun clearListener(current: (WorkerEvent) -> Unit) {
    if (listener !== current) return
    listener = null
    // Runtime resources close before the next runtime starts. Drain old isolates in executor order.
    on {
      val closing = workers.values.toList()
      workers.clear()
      for (worker in closing) worker.terminate(null)
    }
  }

  fun emit(event: WorkerEvent) {
    main.post { listener?.invoke(event) }
  }

  fun on(work: () -> Unit) = executor.execute {
    try {
      work()
    } catch (error: Throwable) {
      Log.e(TAG, "A worker operation failed.", error)
    }
  }

  fun create(context: Context, id: String, source: String) = on {
    if (workers.containsKey(id)) {
      emit(WorkerEvent(id, "", WorkerEventKind.ERROR, "worker: $id already exists."))
      return@on
    }
    val worker = WorkerIsolate(id, source)
    workers[id] = worker
    obtain(context) { connected -> worker.start(connected) }
  }

  fun post(id: String, jobId: String, input: String) = on {
    val worker = workers[id]
    if (worker == null) emit(WorkerEvent(id, jobId, WorkerEventKind.TERMINATED, "worker: the worker is gone."))
    else worker.post(jobId, input)
  }

  fun cancel(id: String, jobId: String) = on { workers[id]?.cancel(jobId) }

  fun terminate(id: String) = on { workers.remove(id)?.terminate("worker: the worker was terminated.") }

  /** Forgets a worker that ended by itself, failing to start or with its sandbox gone. */
  fun forget(id: String) {
    workers.remove(id)
  }

  /** The sandbox died: every isolate in it is gone, and the next worker reconnects. */
  fun sandboxDied(dead: JavaScriptSandbox) {
    if (sandbox === dead) sandbox = null
  }

  /** Connects once per process and shares the sandbox; the callback runs on the executor. */
  private fun obtain(context: Context, callback: (Result<JavaScriptSandbox>) -> Unit) {
    sandbox?.let { return callback(Result.success(it)) }
    waiting.add(callback)
    if (connecting != null) return
    val future =
      try {
        JavaScriptSandbox.createConnectedInstanceAsync(context.applicationContext)
      } catch (error: Throwable) {
        return finishConnecting(Result.failure(error))
      }
    connecting = future
    future.addListener(
      {
        connecting = null
        finishConnecting(runCatching { future.get() }.recoverCatching { throw unwrap(it) })
      },
      executor,
    )
  }

  private fun finishConnecting(result: Result<JavaScriptSandbox>) {
    sandbox = result.getOrNull()
    val callbacks = ArrayList(waiting)
    waiting.clear()
    for (callback in callbacks) callback(result)
  }

  fun unwrap(error: Throwable): Throwable = if (error is ExecutionException) error.cause ?: error else error

  fun <T> listen(future: ListenableFuture<T>, callback: (Result<T>) -> Unit) =
    future.addListener({ callback(runCatching { future.get() }.recoverCatching { throw unwrap(it) }) }, executor)
}

/** One worker's isolate and its job queue. Executor thread only. */
internal class WorkerIsolate(private val id: String, private val source: String) {
  private data class Job(val id: String, val input: String)

  private var sandbox: JavaScriptSandbox? = null
  private var isolate: JavaScriptIsolate? = null
  private var ready = false
  private var dead = false
  private val queue = ArrayDeque<Job>()
  private var running: Job? = null

  fun start(connected: Result<JavaScriptSandbox>) {
    if (dead) return
    val sandbox =
      connected.getOrElse { error ->
        return fail(WorkerEventKind.UNSUPPORTED, "worker: could not start the JavaScript sandbox: ${error.message ?: error}")
      }
    val missing =
      listOf(JavaScriptSandbox.JS_FEATURE_PROMISE_RETURN, JavaScriptSandbox.JS_FEATURE_ISOLATE_TERMINATION).filterNot {
        sandbox.isFeatureSupported(it)
      }
    if (missing.isNotEmpty()) {
      return fail(WorkerEventKind.UNSUPPORTED, "worker: this WebView's sandbox lacks ${missing.joinToString()}; update Android System WebView.")
    }
    this.sandbox = sandbox
    boot()
  }

  /** Creates a fresh isolate and evaluates the worker's source in it, then runs queued jobs. */
  private fun boot() {
    val sandbox = sandbox ?: return
    ready = false
    val next =
      try {
        sandbox.createIsolate()
      } catch (error: Throwable) {
        WorkerSandbox.sandboxDied(sandbox)
        return fail(WorkerEventKind.TERMINATED, "worker: the JavaScript sandbox ended: ${error.message ?: error}")
      }
    isolate = next
    next.addOnTerminatedCallback(WorkerSandbox.executor) { info ->
      // Closing it ourselves (cancel, terminate) is not a death.
      if (isolate !== next || dead) return@addOnTerminatedCallback
      if (info.status == TerminationInfo.STATUS_SANDBOX_DEAD) WorkerSandbox.sandboxDied(sandbox)
      fail(WorkerEventKind.TERMINATED, "worker: the worker's isolate ended: ${info.statusString} ${info.message ?: ""}".trim())
    }
    WorkerSandbox.listen(next.evaluateJavaScriptAsync(source)) { result ->
      if (isolate !== next || dead) return@listen
      result.exceptionOrNull()?.let { error ->
        return@listen fail(WorkerEventKind.ERROR, "worker: the worker's source threw: ${error.message ?: error}")
      }
      ready = true
      pump()
    }
  }

  fun post(jobId: String, input: String) {
    if (dead) return emit(jobId, WorkerEventKind.TERMINATED, "worker: the worker was terminated.")
    queue.addLast(Job(jobId, input))
    pump()
  }

  fun cancel(jobId: String) {
    if (queue.removeAll { it.id == jobId }) return emit(jobId, WorkerEventKind.CANCELLED, "")
    if (running?.id != jobId) return
    // Closing the isolate stops the job's JavaScript; a fresh one takes the queue.
    running = null
    isolate?.close()
    isolate = null
    emit(jobId, WorkerEventKind.CANCELLED, "")
    boot()
  }

  /** Stops the worker; [message] goes to each job it had, unless null because the caller reports once for all. */
  fun terminate(message: String?) {
    if (dead) return
    dead = true
    val pending = listOfNotNull(running) + queue
    queue.clear()
    running = null
    isolate?.close()
    isolate = null
    if (message != null) for (job in pending) emit(job.id, WorkerEventKind.TERMINATED, message)
  }

  private fun pump() {
    val isolate = isolate ?: return
    if (!ready || dead || running != null) return
    val job = queue.removeFirstOrNull() ?: return
    running = job
    val call = "__flyckRun(${JSONObject.quote(job.id)}, ${JSONObject.quote(job.input)})"
    val future =
      try {
        isolate.evaluateJavaScriptAsync(call)
      } catch (error: Throwable) {
        running = null
        return fail(WorkerEventKind.TERMINATED, "worker: the worker's isolate ended: ${error.message ?: error}")
      }
    WorkerSandbox.listen(future) { result ->
      // Cancelled, restarted or terminated meanwhile: that already reported.
      if (running !== job || this.isolate !== isolate) return@listen
      running = null
      val error = result.exceptionOrNull()
      when {
        error == null -> emit(job.id, WorkerEventKind.RESULT, result.getOrThrow())
        error is EvaluationFailedException ->
          emit(job.id, WorkerEventKind.RESULT, JSONObject().put("ok", false).put("name", "Error").put("error", error.message ?: "The job threw.").toString())
        error is IsolateTerminatedException -> {
          // Out of memory or the sandbox died; a job that ran it out of memory fails, the worker restarts.
          emit(job.id, WorkerEventKind.ERROR, "worker: the job's isolate ended: ${error.message ?: error}")
          this.isolate = null
          boot()
          return@listen
        }
        else -> emit(job.id, WorkerEventKind.ERROR, "worker: the job failed: ${error.message ?: error}")
      }
      pump()
    }
  }

  private fun fail(kind: WorkerEventKind, message: String) {
    terminate(null)
    WorkerSandbox.forget(id)
    // An empty job id ends the worker in JavaScript, failing every job it still has.
    WorkerSandbox.emit(WorkerEvent(id, "", kind, message))
  }

  private fun emit(jobId: String, kind: WorkerEventKind, payload: String) =
    WorkerSandbox.emit(WorkerEvent(id, jobId, kind, payload))
}

class HybridWorkers : HybridWorkersSpec() {
  override fun support(): WorkerSupport {
    val reason = WorkerSandbox.unsupportedReason()
    return WorkerSupport(reason == null, reason == null, reason ?: "", if (reason == null) "javascriptengine" else "")
  }

  override fun setListener(listener: Callback<(event: WorkerEvent) -> Unit>) {
    val receive: (WorkerEvent) -> Unit = { event -> listener.callAndForget(event) }
    WorkerSandbox.setListener(receive)
    RuntimeListeners.add { WorkerSandbox.clearListener(receive) }
  }

  override fun create(workerId: String, source: String) = WorkerSandbox.create(AppContext.value, workerId, source)

  override fun post(workerId: String, jobId: String, input: String) = WorkerSandbox.post(workerId, jobId, input)

  override fun cancel(workerId: String, jobId: String) = WorkerSandbox.cancel(workerId, jobId)

  override fun terminate(workerId: String) = WorkerSandbox.terminate(workerId)

  companion object : HybridWorkersSpec.Companion {
    override fun constructor() = HybridWorkers()
  }
}

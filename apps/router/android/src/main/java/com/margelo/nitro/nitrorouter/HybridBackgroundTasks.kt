package com.margelo.nitro.nitrorouter

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.util.Log
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callAndForget
import com.margelo.nitroui.runtime.NitroRuntimeHost
import java.util.UUID
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

internal const val BACKGROUND_TAG = "NitroRouterBackground"

/**
 * Runs background work on the process's JavaScript runtime, from any thread: it posts to the
 * main Looper, starts the bundled JavaScript in Release when no Activity has, and in Debug runs
 * only when a dev runtime is alive, logging why it skipped otherwise.
 */
object HeadlessJs {
  private val main = Handler(Looper.getMainLooper())

  /** Calls [work] on the main Looper with JavaScript running, or [skipped] when none can run. */
  fun run(context: Context, label: String, work: () -> Unit, skipped: () -> Unit = {}) {
    val app = context.applicationContext
    main.post {
      val runtime =
        try {
          NitroRuntimeHost.obtain(app)
        } catch (error: Exception) {
          Log.e(BACKGROUND_TAG, "Could not start JavaScript for $label.", error)
          null
        }
      if (runtime == null) {
        Log.i(BACKGROUND_TAG, "Skipped $label: no JavaScript runtime is available.")
        skipped()
      } else {
        work()
      }
    }
  }
}

/** A background run the OS started, until JavaScript completes it or its deadline arrives. */
internal class TaskRun(val taskId: String, val finish: (Boolean) -> Unit) {
  val id: String = UUID.randomUUID().toString()
}

/** Hands background runs to JavaScript. Confined to the main Looper. */
internal object TaskDispatcher {
  private var onRun: ((String, String) -> Unit)? = null
  private var onExpire: ((String) -> Unit)? = null
  private val running = mutableMapOf<String, TaskRun>()

  fun setHandler(onRun: (String, String) -> Unit, onExpire: (String) -> Unit) {
    this.onRun = onRun
    this.onExpire = onExpire
  }

  /** Starts [run] in JavaScript, which set its handler while its bundle evaluated. */
  fun dispatch(run: TaskRun) {
    val handler = onRun
    if (handler == null) {
      Log.w(BACKGROUND_TAG, "Skipped background task ${run.taskId}: the JavaScript bundle registered no task handler.")
      run.finish(false)
      return
    }
    running[run.id] = run
    handler(run.taskId, run.id)
  }

  /** The OS deadline arrived: JavaScript's signal aborts and the run ends unsuccessfully. */
  fun expire(runId: String) {
    val run = running.remove(runId) ?: return
    onExpire?.invoke(runId)
    run.finish(false)
  }

  fun complete(runId: String, success: Boolean) {
    running.remove(runId)?.finish(success)
  }
}

class HybridBackgroundTasks : HybridBackgroundTasksSpec() {
  private val main = Handler(Looper.getMainLooper())

  override fun setHandler(
    onRun: Callback<(taskId: String, runId: String) -> Unit>,
    onExpire: Callback<(runId: String) -> Unit>,
  ) {
    onMain {
      TaskDispatcher.setHandler({ taskId, runId -> onRun.callAndForget(taskId, runId) }, { runId -> onExpire.callAndForget(runId) })
    }
  }

  override fun complete(runId: String, success: Boolean) = onMain { TaskDispatcher.complete(runId, success) }

  private fun onMain(work: () -> Unit) {
    if (Looper.myLooper() === Looper.getMainLooper()) work() else main.post(work)
  }

  companion object : HybridBackgroundTasksSpec.Companion {
    override fun constructor() = HybridBackgroundTasks()
  }
}

/**
 * Runs one file in `src/tasks/` for WorkManager, with or without an Activity. A stopped worker,
 * such as one past its deadline, aborts the run's signal.
 */
class NitroTaskWorker(context: Context, parameters: WorkerParameters) : CoroutineWorker(context, parameters) {
  override suspend fun doWork(): Result {
    val taskId = inputData.getString(TASK_ID) ?: return Result.failure()
    val finished = CompletableDeferred<Boolean>()
    val run = TaskRun(taskId) { success -> finished.complete(success) }
    HeadlessJs.run(applicationContext, "background task $taskId", { TaskDispatcher.dispatch(run) }) {
      finished.complete(false)
    }
    return try {
      if (finished.await()) Result.success() else Result.failure()
    } finally {
      // Cancelled by WorkManager before JavaScript finished: abort the run's signal.
      if (!finished.isCompleted) withContext(Dispatchers.Main.immediate + kotlinx.coroutines.NonCancellable) { TaskDispatcher.expire(run.id) }
    }
  }

  companion object {
    const val TASK_ID = "taskId"
  }
}

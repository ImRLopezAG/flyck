package com.margelo.nitro.nitrorouter

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.pm.ServiceInfo
import android.os.Build
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.ForegroundInfo
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.OutOfQuotaPolicy
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import java.util.concurrent.TimeUnit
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

  /** Records the process's context before JavaScript runs, so modules work with no Activity. */
  fun prepare(context: Context) {
    AppContext.value = context.applicationContext
  }

  /** Calls [work] on the main Looper with JavaScript running, or [skipped] when none can run. */
  fun run(context: Context, label: String, work: () -> Unit, skipped: () -> Unit = {}) {
    val app = context.applicationContext
    prepare(app)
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

/** The application context, set before any JavaScript runs, by an Activity or by headless work. */
internal object AppContext {
  @Volatile private var context: Context? = null

  var value: Context
    get() = checkNotNull(context) { "nitro-router: no application context yet." }
    set(value) {
      context = value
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

  /** A periodic WorkManager job. Android runs periodic work at most every 15 minutes. */
  override fun schedule(taskId: String, schedule: NativeTaskSchedule): Boolean {
    val network =
      when (schedule.network) {
        TaskNetwork.ANY -> NetworkType.CONNECTED
        TaskNetwork.UNMETERED -> NetworkType.UNMETERED
        else -> NetworkType.NOT_REQUIRED
      }
    val constraints = Constraints.Builder().setRequiredNetworkType(network).setRequiresCharging(schedule.charging).build()
    val seconds = maxOf(schedule.intervalSeconds.toLong(), TimeUnit.MINUTES.toSeconds(15))
    val request =
      PeriodicWorkRequestBuilder<NitroTaskWorker>(seconds, TimeUnit.SECONDS)
        .setConstraints(constraints)
        .setInputData(workDataOf(NitroTaskWorker.TASK_ID to taskId))
        .build()
    WorkManager.getInstance(AppContext.value)
      .enqueueUniquePeriodicWork(workName(taskId), ExistingPeriodicWorkPolicy.UPDATE, request)
    return true
  }

  override fun cancel(taskId: String) {
    WorkManager.getInstance(AppContext.value).cancelUniqueWork(workName(taskId))
  }

  /** Expedited work that keeps the process running until [endFinish]. */
  override fun beginFinish(onExpire: Callback<() -> Unit>): String {
    val token = FinishRegistry.begin { onExpire.callAndForget() }
    val request =
      OneTimeWorkRequestBuilder<FinishWorker>()
        .setExpedited(OutOfQuotaPolicy.RUN_AS_NON_EXPEDITED_WORK_REQUEST)
        .setInputData(workDataOf(FinishWorker.TOKEN to token))
        .build()
    WorkManager.getInstance(AppContext.value)
      .enqueueUniqueWork(FinishWorker.workName(token), ExistingWorkPolicy.REPLACE, request)
    return token
  }

  override fun endFinish(token: String) {
    FinishRegistry.end(token)
  }

  private fun workName(taskId: String) = "nitro-router.task.$taskId"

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

/** The finishing work JavaScript has open, by token, until it ends or the OS stops it. */
internal object FinishRegistry {
  private class Entry(val done: CompletableDeferred<Unit>, val onExpire: () -> Unit)

  private val entries = mutableMapOf<String, Entry>()

  private val main = Handler(Looper.getMainLooper())

  /**
   * Opens finishing work and holds the process's runtime running until it ends, so finishing the
   * Activity does not pause the timers and callbacks the work waits on.
   */
  fun begin(onExpire: () -> Unit): String {
    val token = UUID.randomUUID().toString()
    synchronized(this) { entries[token] = Entry(CompletableDeferred(), onExpire) }
    onMain { NitroRuntimeHost.retain() }
    return token
  }

  private fun onMain(work: () -> Unit) {
    if (Looper.myLooper() === Looper.getMainLooper()) work() else main.post(work)
  }

  @Synchronized fun done(token: String): CompletableDeferred<Unit>? = entries[token]?.done

  fun end(token: String) {
    val entry = synchronized(this) { entries.remove(token) } ?: return
    onMain { NitroRuntimeHost.release() }
    entry.done.complete(Unit)
  }

  fun expire(token: String) {
    val entry = synchronized(this) { entries.remove(token) } ?: return
    // The runtime runs the expiry callback, then may pause with the Activity gone.
    onMain {
      entry.onExpire()
      NitroRuntimeHost.release()
    }
  }
}

/** Keeps the process running while JavaScript finishes work after the app is backgrounded. */
class FinishWorker(context: Context, parameters: WorkerParameters) : CoroutineWorker(context, parameters) {
  override suspend fun doWork(): Result {
    val token = inputData.getString(TOKEN) ?: return Result.success()
    val done = FinishRegistry.done(token) ?: return Result.success()
    try {
      done.await()
    } finally {
      // Stopped by the OS before JavaScript finished: abort its signal.
      if (!done.isCompleted) FinishRegistry.expire(token)
    }
    return Result.success()
  }

  /** Before Android 12, expedited work runs as a foreground service, which needs a notification. */
  override suspend fun getForegroundInfo(): ForegroundInfo = backgroundForegroundInfo(applicationContext, id.hashCode())

  companion object {
    const val TOKEN = "token"

    fun workName(token: String) = "nitro-router.finish.$token"
  }
}

private const val CHANNEL = "nitro-router.background"

/** The quiet notification of nitro-router's foreground background work: finishing work and transfers. */
internal fun backgroundForegroundInfo(context: Context, id: Int): ForegroundInfo {
  val manager = context.getSystemService(NotificationManager::class.java)
  if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && manager.getNotificationChannel(CHANNEL) == null) {
    manager.createNotificationChannel(NotificationChannel(CHANNEL, "Background work", NotificationManager.IMPORTANCE_MIN))
  }
  val icon = context.applicationInfo.icon.takeIf { it != 0 } ?: android.R.drawable.stat_notify_sync
  val builder =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) Notification.Builder(context, CHANNEL)
    else @Suppress("DEPRECATION") Notification.Builder(context)
  val notification = builder.setSmallIcon(icon).setOngoing(true).build()
  return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
    ForegroundInfo(id, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
  } else {
    ForegroundInfo(id, notification)
  }
}

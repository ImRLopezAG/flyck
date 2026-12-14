package com.margelo.nitro.flyck_tasks

import android.app.Activity
import android.app.Application
import android.content.ComponentName
import android.content.Context
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.pm.ServiceInfo
import android.os.Build
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleOwner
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
import com.margelo.nitro.flyck.AppContext
import com.margelo.nitro.flyck.BACKGROUND_TAG
import com.margelo.nitro.flyck.HeadlessJs
import com.margelo.nitro.flyck.notificationSmallIcon
import com.margelo.nitro.flyck.PatchedNitroUi
import com.margelo.nitro.flyck.RuntimeListeners
import com.margelo.nitro.renderer.AndroidHost
import java.util.UUID
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull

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

  /** Forgets [onRun]'s handler, set by a runtime that closed, unless a newer one replaced it. */
  fun clearHandler(onRun: (String, String) -> Unit) {
    if (this.onRun !== onRun) return
    this.onRun = null
    this.onExpire = null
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
    val run: (String, String) -> Unit = { taskId, runId -> onRun.callAndForget(taskId, runId) }
    onMain { TaskDispatcher.setHandler(run) { runId -> onExpire.callAndForget(runId) } }
    // The next runtime sets its own; until then, a run finds no handler instead of a closed runtime.
    RuntimeListeners.add { onMain { TaskDispatcher.clearHandler(run) } }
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

  /**
   * Keeps the process running until [endFinish]. In the foreground nothing more is needed, so the
   * expedited work (which spends the app's quota and may show a notification) is enqueued only if
   * the app is backgrounded before the work ends. A runtime that closes, as on a reload, can no
   * longer end or abort the work, so its open finishes end with it instead of holding the process.
   */
  override fun beginFinish(onExpire: Callback<() -> Unit>): String {
    val token = FinishRegistry.begin { onExpire.callAndForget() }
    FinishRegistry.setForget(token, RuntimeListeners.add { FinishRegistry.abandon(token) })
    onMain { FinishLifetime.watch(token) }
    return token
  }

  override fun endFinish(token: String) = FinishRegistry.end(token)

  private fun workName(taskId: String) = "flyck.task.$taskId"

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

/**
 * The finishing work JavaScript has open, by token, until it ends, the OS stops it, or its runtime
 * closes. Every exit releases the runtime hold, the lifecycle watch and the runtime-close listener.
 */
internal object FinishRegistry {
  private class Entry(val onExpire: () -> Unit) {
    val done = CompletableDeferred<Unit>()
    /** Stops waiting for the app to stop. It holds the Activity or Application it waits on. Main Looper only. */
    var unwatch: (() -> Unit)? = null
    /** Forgets the listener that abandons this work when its runtime closes. */
    var forget: (() -> Unit)? = null
    /** Whether its worker is enqueued. */
    var backgrounded = false
  }

  private val entries = mutableMapOf<String, Entry>()

  private val main = Handler(Looper.getMainLooper())

  /**
   * Opens finishing work and holds the process's runtime running until it ends, so finishing the
   * Activity does not pause the timers and callbacks the work waits on.
   */
  fun begin(onExpire: () -> Unit): String {
    val token = UUID.randomUUID().toString()
    synchronized(this) { entries[token] = Entry(onExpire) }
    onMain { PatchedNitroUi.retainRuntime() }
    return token
  }

  private fun onMain(work: () -> Unit) {
    if (Looper.myLooper() === Looper.getMainLooper()) work() else main.post(work)
  }

  @Synchronized fun isOpen(token: String): Boolean = token in entries

  @Synchronized fun done(token: String): CompletableDeferred<Unit>? = entries[token]?.done

  fun setForget(token: String, forget: () -> Unit) {
    val open = synchronized(this) { entries[token]?.also { it.forget = forget } != null }
    if (!open) forget()
  }

  /** Replaces how to stop waiting for the app to stop; false once the work has ended. Main Looper only. */
  @Synchronized fun setUnwatch(token: String, unwatch: (() -> Unit)?): Boolean {
    val entry = entries[token] ?: return false
    entry.unwatch = unwatch
    return true
  }

  /** No Activity is started: enqueues the work's worker, once. Main Looper only. */
  fun background(token: String) {
    synchronized(this) {
      val entry = entries[token] ?: return
      entry.unwatch = null
      if (entry.backgrounded) return
      entry.backgrounded = true
    }
    // A configuration change pauses the runtime even while held. Recover when no
    // replacement window attached, or the Activity finished before the hold ran.
    PatchedNitroUi.activateRuntime()
    val request =
      OneTimeWorkRequestBuilder<FinishWorker>()
        .setExpedited(OutOfQuotaPolicy.RUN_AS_NON_EXPEDITED_WORK_REQUEST)
        .setInputData(workDataOf(FinishWorker.TOKEN to token))
        .build()
    WorkManager.getInstance(AppContext.value)
      .enqueueUniqueWork(FinishWorker.workName(token), ExistingWorkPolicy.REPLACE, request)
  }

  /** JavaScript ended the work. */
  fun end(token: String) = close(token) {}

  /** The OS, or the worker's limit, stopped the work first: JavaScript's signal aborts. */
  fun expire(token: String) = onMain { close(token) { entry -> entry.onExpire() } }

  /** The work's runtime closed, so nothing can end it or receive its expiry. */
  fun abandon(token: String) = close(token) {}

  private fun close(token: String, then: (Entry) -> Unit) {
    val entry = synchronized(this) { entries.remove(token) } ?: return
    entry.done.complete(Unit)
    entry.forget?.invoke()
    // The runtime runs the expiry callback, then may pause with the Activity gone.
    onMain {
      try {
        entry.unwatch?.invoke()
        then(entry)
      } finally {
        PatchedNitroUi.releaseRuntime()
      }
    }
  }
}

/**
 * Enqueues an open finish's worker once no Activity is started. An Activity recreated for a
 * configuration change hands the wait to its replacement rather than spending expedited quota.
 * Main Looper only.
 */
internal object FinishLifetime {
  /** How long a configuration change may take to start the replacement Activity. */
  private const val REPLACEMENT_MS = 5_000L

  private val main = Handler(Looper.getMainLooper())

  fun watch(token: String) {
    if (!FinishRegistry.isOpen(token)) return
    val activity = runCatching { AndroidHost.activity }.getOrNull()
    if (activity == null || !activity.lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED)) {
      FinishRegistry.background(token)
    } else {
      observe(token, activity, activity.lifecycle)
    }
  }

  /** Waits for [activity], started or starting, to stop. */
  private fun observe(token: String, activity: Activity, lifecycle: Lifecycle) {
    val observer =
      object : DefaultLifecycleObserver {
        override fun onStop(owner: LifecycleOwner) {
          lifecycle.removeObserver(this)
          if (!FinishRegistry.setUnwatch(token, null)) return
          if (activity.isChangingConfigurations) {
            awaitReplacement(token, activity.application, activity.componentName, activity.taskId)
          } else FinishRegistry.background(token)
        }
      }
    if (!FinishRegistry.setUnwatch(token) { lifecycle.removeObserver(observer) }) return
    lifecycle.addObserver(observer)
  }

  /** Waits for the Activity a configuration change starts, or enqueues the worker if none starts in time. */
  private fun awaitReplacement(token: String, application: Application, component: ComponentName, taskId: Int) {
    lateinit var unwatch: () -> Unit
    val timeout = Runnable {
      unwatch()
      FinishRegistry.background(token)
    }
    val callbacks =
      object : Application.ActivityLifecycleCallbacks {
        override fun onActivityStarted(activity: Activity) {
          if (activity.componentName != component || activity.taskId != taskId) return
          unwatch()
          val lifecycle = (activity as? LifecycleOwner)?.lifecycle
          if (lifecycle == null) FinishRegistry.background(token) else observe(token, activity, lifecycle)
        }

        override fun onActivityCreated(activity: Activity, savedInstanceState: Bundle?) {}

        override fun onActivityResumed(activity: Activity) {}

        override fun onActivityPaused(activity: Activity) {}

        override fun onActivityStopped(activity: Activity) {}

        override fun onActivitySaveInstanceState(activity: Activity, outState: Bundle) {}

        override fun onActivityDestroyed(activity: Activity) {}
      }
    unwatch = {
      application.unregisterActivityLifecycleCallbacks(callbacks)
      main.removeCallbacks(timeout)
    }
    if (!FinishRegistry.setUnwatch(token, unwatch)) return
    application.registerActivityLifecycleCallbacks(callbacks)
    main.postDelayed(timeout, REPLACEMENT_MS)
  }
}

/**
 * Keeps the process running while JavaScript finishes work after the app is backgrounded, for at
 * most [LIMIT_MINUTES], less when the OS stops it first. A worker that WorkManager reruns in a new
 * process finds no open work, since the JavaScript that began it is gone, and succeeds at once.
 */
class FinishWorker(context: Context, parameters: WorkerParameters) : CoroutineWorker(context, parameters) {
  override suspend fun doWork(): Result {
    val token = inputData.getString(TOKEN) ?: return Result.success()
    val done = FinishRegistry.done(token) ?: return Result.success()
    try {
      // Bounded even where the OS sets no deadline, as for the foreground service before Android 12.
      withTimeoutOrNull(TimeUnit.MINUTES.toMillis(LIMIT_MINUTES)) { done.await() }
    } finally {
      // Stopped by the OS or the limit before JavaScript finished: abort its signal.
      if (!done.isCompleted) FinishRegistry.expire(token)
    }
    return Result.success()
  }

  /** Before Android 12, expedited work runs as a foreground service, which needs a notification. */
  override suspend fun getForegroundInfo(): ForegroundInfo = backgroundForegroundInfo(applicationContext, id.hashCode())

  companion object {
    const val TOKEN = "token"

    /** WorkManager's limit for the non-expedited work an exhausted quota falls back to. */
    const val LIMIT_MINUTES = 10L

    fun workName(token: String) = "flyck.finish.$token"
  }
}

private const val CHANNEL = "flyck.background"

/** The quiet notification of flyck's foreground background work: finishing work and transfers. */
internal fun backgroundForegroundInfo(context: Context, id: Int): ForegroundInfo {
  val manager = context.getSystemService(NotificationManager::class.java)
  if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && manager.getNotificationChannel(CHANNEL) == null) {
    manager.createNotificationChannel(NotificationChannel(CHANNEL, "Background work", NotificationManager.IMPORTANCE_MIN))
  }
  val icon = notificationSmallIcon(context, android.R.drawable.stat_notify_sync)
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

package com.margelo.nitro.flyck_notifications

import com.margelo.nitro.flyck.*

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.util.Log
import java.util.UUID
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import org.json.JSONObject

private const val SILENT_PUSH_TAG = "FlyckBackground"

/** A silent push, until JavaScript completes it or its deadline arrives. */
internal class SilentPush(val data: String, val finish: (Boolean) -> Unit) {
  val id: String = UUID.randomUUID().toString()
}

/**
 * Hands silent pushes to JavaScript on the process's runtime, which [HeadlessJs] starts when no
 * Activity has. Confined to the main Looper.
 */
internal object SilentPushDispatcher {
  /**
   * FCM gives `onMessageReceived` about 20 seconds before it may end the process, so a push
   * JavaScript has not completed by then is expired.
   */
  const val DEADLINE_SECONDS = 20L

  private var onPush: ((String, String) -> Unit)? = null
  private var onExpire: ((String) -> Unit)? = null
  private val running = mutableMapOf<String, SilentPush>()

  fun setHandler(onPush: (String, String) -> Unit, onExpire: (String) -> Unit) {
    this.onPush = onPush
    this.onExpire = onExpire
  }

  /** Forgets [onPush]'s handler, set by a runtime that closed, unless a newer one replaced it. */
  fun clearHandler(onPush: (String, String) -> Unit) {
    if (this.onPush !== onPush) return
    this.onPush = null
    this.onExpire = null
  }

  /** Starts [push] in JavaScript, which set its handler while its bundle evaluated. */
  fun dispatch(push: SilentPush) {
    val handler = onPush
    if (handler == null) {
      Log.w(SILENT_PUSH_TAG, "Skipped a silent push: the JavaScript bundle registered no silent push handler.")
      push.finish(false)
      return
    }
    running[push.id] = push
    handler(push.id, push.data)
  }

  /** The deadline arrived: JavaScript's signal aborts and the push ends unsuccessfully. */
  fun expire(pushId: String) {
    val push = running.remove(pushId) ?: return
    onExpire?.invoke(pushId)
    push.finish(false)
  }

  fun complete(pushId: String, success: Boolean) {
    running.remove(pushId)?.finish(success)
  }
}

/** Where FCM data messages become silent pushes. */
internal object SilentPushes {
  private val main = Handler(Looper.getMainLooper())

  /**
   * Runs JavaScript's silent push handlers for [data]. FCM calls this on its own worker thread
   * and may end the process once it returns, so it waits for JavaScript to finish, up to the
   * deadline. Called on the main thread it only starts the push.
   */
  fun receive(context: Context, data: Map<String, String>) {
    val finished = CountDownLatch(1)
    // The push holds the runtime from the moment it starts until it completes, expires or is
    // skipped, so a finished Activity's paused runtime still runs the handler.
    var held = false
    val release = {
      if (held) {
        held = false
        PatchedNitroUi.releaseRuntime()
      }
      finished.countDown()
    }
    val push = SilentPush(JSONObject(data).toString()) { release() }
    HeadlessJs.run(
      context,
      "silent push",
      {
        PatchedNitroUi.retainRuntime()
        held = true
        PatchedNitroUi.activateRuntime()
        SilentPushDispatcher.dispatch(push)
      },
    ) { release() }
    if (Looper.myLooper() === Looper.getMainLooper()) return
    if (!finished.await(SilentPushDispatcher.DEADLINE_SECONDS, TimeUnit.SECONDS)) {
      main.post { SilentPushDispatcher.expire(push.id) }
    }
  }
}

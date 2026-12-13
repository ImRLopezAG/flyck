package com.margelo.nitro.flyck_notifications

import com.margelo.nitro.flyck.*

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.os.Handler
import android.os.Looper
import java.util.UUID
import org.json.JSONObject

/**
 * Notifications that would show while a window is on screen. With a JavaScript listener, each is
 * held until JavaScript answers how to show it, or shown after a short wait; otherwise it shows
 * straight away.
 */
internal object ForegroundNotifications {
  /** How long a notification waits for JavaScript's answer before it shows. */
  private const val ANSWER_TIMEOUT_MS = 2000L

  private val mainHandler = Handler(Looper.getMainLooper())
  private val listeners = linkedMapOf<Int, (NativeForegroundNotification) -> Unit>()
  private val pending = mutableMapOf<String, () -> Unit>()
  private var nextId = 0

  /** Calls `show` unless JavaScript answers `none` for a notification arriving in the foreground. */
  fun present(
    id: String,
    title: String?,
    body: String?,
    url: String?,
    data: String,
    conversationId: String?,
    show: () -> Unit,
  ) {
    val requestId = UUID.randomUUID().toString()
    val current: List<(NativeForegroundNotification) -> Unit>
    synchronized(this) {
      current = if (AppLifecycleStore.anyWindowOnScreen()) listeners.values.toList() else emptyList()
      if (current.isNotEmpty()) pending[requestId] = show
    }
    if (current.isEmpty()) return show()
    val event = NativeForegroundNotification(requestId, id, title, body, url, data, conversationId)
    mainHandler.post { for (listener in current) listener(event) }
    mainHandler.postDelayed({ answer(requestId, "banner") }, ANSWER_TIMEOUT_MS)
  }

  fun answer(requestId: String, presentation: String) {
    val show = synchronized(this) { pending.remove(requestId) } ?: return
    if (presentation != "none") show()
  }

  @Synchronized
  fun add(listener: (NativeForegroundNotification) -> Unit): Int {
    val id = nextId++
    listeners[id] = listener
    return id
  }

  @Synchronized
  fun remove(id: Int) {
    listeners.remove(id)
  }
}

/**
 * Action buttons and replies, kept until a JavaScript listener receives them: an action can start
 * the app before its router exists.
 */
internal object NotificationResponses {
  private val mainHandler = Handler(Looper.getMainLooper())
  private val queued = mutableListOf<NativeNotificationResponse>()
  private val listeners = linkedMapOf<Int, (NativeNotificationResponse) -> Unit>()
  private var nextId = 0

  fun receive(response: NativeNotificationResponse) {
    val current: List<(NativeNotificationResponse) -> Unit>
    synchronized(this) {
      current = listeners.values.toList()
      if (current.isEmpty()) queued.add(response)
    }
    for (listener in current) listener(response)
  }

  fun add(listener: (NativeNotificationResponse) -> Unit): Int {
    val id: Int
    val pendingResponses: List<NativeNotificationResponse>
    synchronized(this) {
      id = nextId++
      listeners[id] = listener
      pendingResponses = queued.toList()
      queued.clear()
    }
    // Delivered after `addResponseListener` returns, so JavaScript is not re-entered from its own call.
    if (pendingResponses.isNotEmpty()) mainHandler.post { for (response in pendingResponses) listener(response) }
    return id
  }

  @Synchronized
  fun remove(id: Int) {
    listeners.remove(id)
  }
}

/** A payload's custom data as a JSON object, leaving out the keys flyck reads itself. */
internal fun notificationData(values: Map<String, String>): String {
  val json = JSONObject()
  for ((key, value) in values) {
    if (key == "url" || key == "title" || key == "body" || key == "conversation" || key == "flyck.view" ||
      key.startsWith("google.") || key.startsWith("gcm.")
    ) {
      continue
    }
    json.put(key, value)
  }
  return json.toString()
}

/**
 * The devtools "send test push" on Android: `adb shell am broadcast` with `title`, `body`, `url`
 * and a JSON `data` extra posts a notification as a push would, asking the app how to show it
 * when it is on screen. Only the shell holds the DUMP permission the manifest entry requires, and
 * builds that are not debuggable ignore it.
 */
class NotificationTestPushReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (context.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE == 0) return
    val title = intent.getStringExtra("title") ?: "Test push"
    val data = intent.getStringExtra("data")?.let { runCatching { JSONObject(it).toString() }.getOrNull() } ?: "{}"
    LocalNotifications.showPush(
      context,
      title,
      intent.getStringExtra("body"),
      intent.getStringExtra("url"),
      data,
      // react-notifications — begin
      view = intent.getStringExtra("view"),
      // react-notifications — end
    )
  }
}

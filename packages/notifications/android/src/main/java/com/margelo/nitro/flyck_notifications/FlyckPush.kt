package com.margelo.nitro.flyck_notifications

import com.margelo.nitro.flyck.*

import android.content.Context
import org.json.JSONObject

/**
 * Where the FCM messaging service `flyck setup` copies into the app hands its tokens and
 * messages. Token listeners hear each token that differs from the last one the app saw, across
 * launches too.
 */
object FlyckPush {
  private const val PREFERENCES = "flyck.push"
  private const val TOKEN = "token"
  // react-notifications — begin
  /** The data key a push carries a rendered notification view under. */
  const val VIEW_KEY = "flyck.view"
  // react-notifications — end

  private val listeners = linkedMapOf<Int, (String) -> Unit>()
  private var nextId = 0

  fun receiveToken(context: Context, token: String) {
    val preferences = context.applicationContext.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE)
    val current: List<(String) -> Unit>
    synchronized(this) {
      if (preferences.getString(TOKEN, null) == token) return
      preferences.edit().putString(TOKEN, token).apply()
      current = listeners.values.toList()
    }
    for (listener in current) listener(token)
  }

  fun receiveMessage(context: Context, data: Map<String, String>, title: String?, body: String?) {
    // notifications-routing — begin
    // FCM hands a notification message to the app only while it is in the foreground; it shows
    // as the app decides, like a local one.
    // A data message with a `conversation` key, the JSON of a notification's `conversation`, shows
    // as a conversation whether the app is in the foreground or not.
    val conversation = data["conversation"]?.let { runCatching { JSONObject(it) }.getOrNull() }
    if (conversation != null && conversation.optString("id").isNotEmpty()) {
      val shown = title ?: conversation.optString("title").ifEmpty { null } ?: lastSender(conversation) ?: ""
      LocalNotifications.showPush(
        context,
        shown,
        body ?: lastText(conversation),
        data["url"],
        notificationData(data),
        conversation,
        "conversation:${conversation.getString("id")}",
      )
      return
    }
    if (title != null) LocalNotifications.showPush(context, title, body, data["url"], notificationData(data))
    // notifications-routing — end
    // react-notifications — begin
    // A data message with a rendered notification view (`flyck.view`, from renderNotificationView
    // on the server) and its title: the system never draws a data message, so it posts here with
    // the custom view, whether the app is in the foreground or not.
    val view = data[VIEW_KEY]
    val viewTitle = data["title"]
    if (title == null && view != null && viewTitle != null) {
      LocalNotifications.showPush(context, viewTitle, data["body"], data["url"], notificationData(data), view = view)
      return
    }
    // react-notifications — end
    // notifications-silent — begin
    // Only a data-only message is silent: FCM also delivers a notification message here while the
    // app is in the foreground, and that one is not a silent push.
    if (title == null && body == null) SilentPushes.receive(context, data)
    // notifications-silent — end
  }

  private fun lastMessage(conversation: JSONObject): JSONObject? =
    conversation.optJSONArray("messages")?.let { if (it.length() == 0) null else it.optJSONObject(it.length() - 1) }

  private fun lastText(conversation: JSONObject): String? = lastMessage(conversation)?.optString("text")?.ifEmpty { null }

  private fun lastSender(conversation: JSONObject): String? =
    lastMessage(conversation)?.optJSONObject("sender")?.optString("name")?.ifEmpty { null }

  @Synchronized
  internal fun add(listener: (String) -> Unit): Int {
    val id = nextId++
    listeners[id] = listener
    return id
  }

  @Synchronized
  internal fun remove(id: Int) {
    listeners.remove(id)
  }
}

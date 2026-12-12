package com.margelo.nitro.flyck_notifications
import android.content.Intent
import com.margelo.nitro.flyck.*
// notifications-routing — begin
/** A tap on one of this app's notifications or on a push the system showed, and notification actions. */
class NotificationsActivityListener : FlyckActivityListener {
  override fun onIntent(activity: FlyckActivity, intent: Intent): Boolean =
    when (intent.action) {
      LocalNotifications.OPEN_ACTION -> {
        if (activity.fromThisApp(intent)) forwardNotification(activity, intent)
        true
      }
      Intent.ACTION_MAIN -> forwardPushTap(activity, intent)
      else -> false
    }

  /** A tap opens the notification's URL; an action button or reply goes to `onAction`. */
  private fun forwardNotification(activity: FlyckActivity, intent: Intent) {
    val id = intent.getStringExtra(LocalNotifications.ID_EXTRA) ?: return
    val url = intent.getStringExtra(LocalNotifications.URL_EXTRA)
    val actionId = intent.getStringExtra(LocalNotifications.ACTION_EXTRA)
    if (actionId == null) {
      if (url != null) IncomingUrlStore.receive(activity.windowId, url, IncomingSource.NOTIFICATION)
      return
    }
    val text =
      androidx.core.app.RemoteInput.getResultsFromIntent(intent)?.getCharSequence(LocalNotifications.REPLY_KEY)?.toString()
    // An action leaves its notification up; a reply's would show a spinner until it is replaced. A
    // conversation's is posted again with the reply once the app handled it (`finishReply`).
    val conversationId = intent.getStringExtra(LocalNotifications.CONVERSATION_EXTRA)
    if (conversationId == null || text == null) {
      androidx.core.app.NotificationManagerCompat.from(activity).cancel(id, 0)
    }
    val data = intent.getStringExtra(LocalNotifications.DATA_EXTRA) ?: "{}"
    NotificationResponses.receive(NativeNotificationResponse(id, actionId, text, url, data, conversationId))
  }

  /**
   * A tap on a push the system showed while the app was in the background starts the launcher
   * activity with the message's data as extras. Any app can start it that way, so only a full URL
   * opens, which the routes' `linking` policy then checks like any outside deep link.
   */
  private fun forwardPushTap(activity: FlyckActivity, intent: Intent): Boolean {
    if (intent.getStringExtra("google.message_id") == null) return false
    val url = intent.getStringExtra("url") ?: return true
    if (android.net.Uri.parse(url).scheme.isNullOrEmpty()) return true
    IncomingUrlStore.receive(activity.windowId, url, IncomingSource.NOTIFICATION)
    return true
  }
}
// notifications-routing — end

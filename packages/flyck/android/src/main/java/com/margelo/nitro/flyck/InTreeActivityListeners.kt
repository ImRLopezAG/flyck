package com.margelo.nitro.flyck

import android.content.Intent
import android.os.Bundle

// telemetry-adapters — begin
/** Starts native crash reporting again for an activity; `TelemetryInitProvider` starts it first. */
class TelemetryActivityListener : FlyckActivityListener {
  override fun onCreate(activity: FlyckActivity, savedInstanceState: Bundle?) {
    TelemetrySentry.start(activity)
  }
}
// telemetry-adapters — end

// biometric — begin
/**
 * Keeps the app switcher blank while a session sits behind the lock. Recents opened from the app
 * shows the live window, so a screen hidden in the app switcher is covered whenever the activity
 * leaves the front.
 */
class BiometricActivityListener : FlyckActivityListener {
  override fun onCreate(activity: FlyckActivity, savedInstanceState: Bundle?) {
    PrivacyShield.apply(activity)
    LockCover.reattach(activity)
  }

  override fun onPause(activity: FlyckActivity) = PrivacyShield.onBackground(activity)

  override fun onResume(activity: FlyckActivity) = PrivacyShield.onForeground()

  override fun onTopResumedActivityChanged(activity: FlyckActivity, isTopResumedActivity: Boolean) {
    if (isTopResumedActivity) PrivacyShield.onForeground() else PrivacyShield.onBackground(activity)
  }

  override fun onDestroy(activity: FlyckActivity) = PrivacyShield.onDestroyed(activity)
}
// biometric — end

// auth — begin
/** A sign-in's callback goes to the pending `openAuthSession`, never to routing. */
class AuthActivityListener : FlyckActivityListener {
  override fun onIntent(activity: FlyckActivity, intent: Intent): Boolean {
    if (intent.action != Intent.ACTION_VIEW || intent.data?.scheme.isNullOrEmpty()) return false
    val url = intent.dataString ?: return false
    return AuthSessions.complete(url)
  }
}
// auth — end

// search-indexing — begin
/**
 * Opens an indexed page. Only an intent this app built, carrying the install's secret, opens one,
 * and only as an app path, so no other app can route through it.
 */
class SearchIndexActivityListener : FlyckActivityListener {
  override fun onIntent(activity: FlyckActivity, intent: Intent): Boolean {
    if (intent.action != FlyckActivity.SEARCH_ACTION) return false
    val href = intent.getStringExtra(FlyckActivity.HREF_EXTRA) ?: return true
    if (activity.fromThisApp(intent) && href.startsWith("/") && !href.startsWith("//") && !href.startsWith("/\\")) {
      IncomingUrlStore.receive(activity.windowId, href, IncomingSource.SEARCH)
    }
    return true
  }
}
// search-indexing — end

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
    // An action leaves its notification up; a reply's would show a spinner until it is replaced.
    androidx.core.app.NotificationManagerCompat.from(activity).cancel(id, 0)
    val data = intent.getStringExtra(LocalNotifications.DATA_EXTRA) ?: "{}"
    NotificationResponses.receive(NativeNotificationResponse(id, actionId, text, url, data))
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

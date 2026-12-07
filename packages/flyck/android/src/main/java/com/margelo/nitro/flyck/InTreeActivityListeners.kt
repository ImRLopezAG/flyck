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

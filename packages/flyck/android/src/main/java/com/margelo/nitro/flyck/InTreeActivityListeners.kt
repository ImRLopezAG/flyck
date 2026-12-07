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

// screen-security — begin
/**
 * Applies the privacy shield to each activity and covers a screen hidden in the app switcher
 * whenever the activity leaves the front: Recents opened from the app shows the live window. It
 * runs with or without `@flyck/auth`; the lock only adds its reason through `PrivacyShield.setEnabled`.
 */
class PrivacyActivityListener : FlyckActivityListener {
  override fun onCreate(activity: FlyckActivity, savedInstanceState: Bundle?) = PrivacyShield.apply(activity)

  override fun onPause(activity: FlyckActivity) = PrivacyShield.onBackground(activity)

  override fun onResume(activity: FlyckActivity) = PrivacyShield.onForeground()

  override fun onTopResumedActivityChanged(activity: FlyckActivity, isTopResumedActivity: Boolean) {
    if (isTopResumedActivity) PrivacyShield.onForeground() else PrivacyShield.onBackground(activity)
  }

  override fun onDestroy(activity: FlyckActivity) = PrivacyShield.onDestroyed(activity)
}
// screen-security — end

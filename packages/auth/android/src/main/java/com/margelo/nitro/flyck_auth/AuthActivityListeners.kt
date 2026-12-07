package com.margelo.nitro.flyck_auth
import android.content.Intent
import android.os.Bundle
import com.margelo.nitro.flyck.*
// biometric — begin
/**
 * Shows the lock cover again on a recreated activity. The core's `PrivacyActivityListener` covers
 * the app switcher; the lock only adds its reason to the core's `PrivacyShield`.
 */
class LockCoverActivityListener : FlyckActivityListener {
  override fun onCreate(activity: FlyckActivity, savedInstanceState: Bundle?) = LockCover.reattach(activity)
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

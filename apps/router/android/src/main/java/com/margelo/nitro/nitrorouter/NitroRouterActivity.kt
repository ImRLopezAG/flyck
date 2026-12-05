package com.margelo.nitro.nitrorouter

import android.content.Intent
import android.os.Bundle
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import com.margelo.nitroui.runtime.NitroActivity

/**
 * The activity of a nitro-router app: Nitro UI's, plus the URLs the app is opened with, the
 * app state of its window, one per task, and its navigation state across a system-initiated close. Adopt it by making the app's `MainActivity` extend it.
 */
open class NitroRouterActivity : NitroActivity() {
  private val windowId: String
    get() = taskId.toString()

  /** Started is visible but not taking input, resumed is active, stopped is in the background. */
  private val appStateObserver = LifecycleEventObserver { _, event ->
    val state =
      when (event) {
        // An activity recreated by a rotation starts while its window is still active.
        Lifecycle.Event.ON_START ->
          if (AppLifecycleStore.state(windowId) == WindowState.BACKGROUND) WindowState.INACTIVE else null
        Lifecycle.Event.ON_PAUSE -> WindowState.INACTIVE
        Lifecycle.Event.ON_RESUME -> WindowState.ACTIVE
        Lifecycle.Event.ON_STOP -> WindowState.BACKGROUND
        else -> null
      }
    // A rotation stops and recreates the activity; the window never left the screen.
    if (state != null && !isChangingConfigurations) AppLifecycleStore.report(windowId, state)
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    // telemetry-adapters — begin
    TelemetrySentry.start(this)
    // telemetry-adapters — end
    HeadlessJs.prepare(this)
    // Recorded before the app starts, so the window's router follows this activity's state.
    AppLifecycleStore.connect(windowId)
    if (savedInstanceState == null) AppLifecycleStore.report(windowId, WindowState.INACTIVE)
    // The system hands back the saved-instance bundle only when it, not the user, closed the task.
    restoreNavigationState(savedInstanceState)
    lifecycle.addObserver(appStateObserver)
    // biometric — begin
    // A recreated activity keeps the app switcher blank while a session sits behind the lock.
    PrivacyShield.apply(this)
    LockCover.reattach(this)
    // biometric — end
    // Recorded before the app starts, so the router's first load can start at it. A recreated
    // activity keeps its runtime and its launch intent, which was already handed over.
    if (savedInstanceState == null) {
      IncomingUrlStore.beginLaunch(windowId)
      forward(intent)
    }
    super.onCreate(savedInstanceState)
  }

  // biometric — begin
  // Recents opened from the app shows the live window, so a screen hidden in the app switcher is
  // covered whenever the activity leaves the front.
  override fun onPause() {
    PrivacyShield.onBackground(this)
    super.onPause()
  }

  override fun onResume() {
    super.onResume()
    PrivacyShield.onForeground()
  }

  override fun onTopResumedActivityChanged(isTopResumedActivity: Boolean) {
    super.onTopResumedActivityChanged(isTopResumedActivity)
    if (isTopResumedActivity) PrivacyShield.onForeground() else PrivacyShield.onBackground(this)
  }

  override fun onDestroy() {
    PrivacyShield.onDestroyed(this)
    super.onDestroy()
  }
  // biometric — end

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
    forward(intent)
  }

  override fun onSaveInstanceState(outState: Bundle) {
    super.onSaveInstanceState(outState)
    val snapshot = NavigationStateStore.snapshot(windowId) ?: return
    outState.putString(NAVIGATION_SNAPSHOT, snapshot)
    outState.putDouble(NAVIGATION_SAVED_AT, System.currentTimeMillis().toDouble())
  }

  private fun restoreNavigationState(savedInstanceState: Bundle?) {
    val snapshot = savedInstanceState?.getString(NAVIGATION_SNAPSHOT) ?: return
    val savedAt = savedInstanceState.getDouble(NAVIGATION_SAVED_AT)
    NavigationStateStore.restore(windowId, SavedNavigationState(snapshot, savedAt))
  }

  private fun forward(intent: Intent?) {
    when (intent?.action) {
      Intent.ACTION_VIEW -> {
        // A view intent is an outside deep link and carries a full URL. A bare app path would skip
        // the routes' `linking` policy, which only shortcuts and Handoff may do.
        if (intent.data?.scheme.isNullOrEmpty()) return
        val url = intent.dataString ?: return
        // auth — begin
        // A sign-in's callback goes to the pending `openAuthSession`, never to routing.
        if (AuthSessions.complete(url)) return
        // auth — end
        IncomingUrlStore.receive(windowId, url)
      }
      SHORTCUT_ACTION -> {
        val href = intent.getStringExtra(HREF_EXTRA) ?: return
        if (fromThisApp(intent) || href in staticShortcutHrefs()) {
          IncomingUrlStore.receive(windowId, href, IncomingSource.SHORTCUT)
        }
      }
      // search-indexing — begin
      SEARCH_ACTION -> {
        // Only an intent this app built, carrying the install's secret, opens an indexed page,
        // and only as an app path, so no other app can route through it.
        val href = intent.getStringExtra(HREF_EXTRA) ?: return
        if (fromThisApp(intent) && href.startsWith("/") && !href.startsWith("//") && !href.startsWith("/\\")) {
          IncomingUrlStore.receive(windowId, href, IncomingSource.SEARCH)
        }
      }
      // search-indexing — end
      WINDOW_ACTION -> if (fromThisApp(intent)) IncomingUrlStore.receive(windowId, intent.getStringExtra(HREF_EXTRA) ?: return)
      // notifications-routing — begin
      LocalNotifications.OPEN_ACTION -> if (fromThisApp(intent)) forwardNotification(intent)
      Intent.ACTION_MAIN -> forwardPushTap(intent)
      // notifications-routing — end
    }
  }

  // notifications-routing — begin
  /** A tap on one of this app's notifications opens its URL; an action button or reply goes to `onAction`. */
  private fun forwardNotification(intent: Intent) {
    val id = intent.getStringExtra(LocalNotifications.ID_EXTRA) ?: return
    val url = intent.getStringExtra(LocalNotifications.URL_EXTRA)
    val actionId = intent.getStringExtra(LocalNotifications.ACTION_EXTRA)
    if (actionId == null) {
      if (url != null) IncomingUrlStore.receive(windowId, url, IncomingSource.NOTIFICATION)
      return
    }
    val text =
      androidx.core.app.RemoteInput.getResultsFromIntent(intent)?.getCharSequence(LocalNotifications.REPLY_KEY)?.toString()
    // An action leaves its notification up; a reply's would show a spinner until it is replaced.
    androidx.core.app.NotificationManagerCompat.from(this).cancel(id, 0)
    val data = intent.getStringExtra(LocalNotifications.DATA_EXTRA) ?: "{}"
    NotificationResponses.receive(NativeNotificationResponse(id, actionId, text, url, data))
  }

  /**
   * A tap on a push the system showed while the app was in the background starts the launcher
   * activity with the message's data as extras. Any app can start it that way, so only a full URL
   * opens, which the routes' `linking` policy then checks like any outside deep link.
   */
  private fun forwardPushTap(intent: Intent) {
    if (intent.getStringExtra("google.message_id") == null) return
    val url = intent.getStringExtra("url") ?: return
    if (android.net.Uri.parse(url).scheme.isNullOrEmpty()) return
    IncomingUrlStore.receive(windowId, url, IncomingSource.NOTIFICATION)
  }
  // notifications-routing — end

  /**
   * The activity is exported, so any app can send it these actions. Intents this app built,
   * dynamic shortcuts and new windows, carry the install's secret.
   */
  private fun fromThisApp(intent: Intent) = intent.getStringExtra(TOKEN_EXTRA) == InstallToken.value(this)

  /** The hrefs of the static shortcuts `nitro-router setup` wrote, which carry no secret. */
  private fun staticShortcutHrefs(): Set<String> {
    val id = resources.getIdentifier(STATIC_HREFS, "array", packageName)
    return if (id == 0) emptySet() else resources.getStringArray(id).toSet()
  }

  companion object {
    /** The intent action of nitro-router's shortcuts; `setup` writes it into static ones. */
    const val SHORTCUT_ACTION = "dev.nitrorouter.SHORTCUT"
    // search-indexing — begin
    /** The intent action a search result opens its page with; the intent carries the install's secret. */
    const val SEARCH_ACTION = "dev.nitrorouter.SEARCH"
    // search-indexing — end
    /** The intent action `openWindow` starts a new window's activity with. */
    const val WINDOW_ACTION = "dev.nitrorouter.WINDOW"
    /** The intent extra holding the app href a shortcut or new window opens. */
    const val HREF_EXTRA = "href"
    /** The intent extra holding the install's secret on intents this app built. */
    const val TOKEN_EXTRA = "token"
    /** The string array `nitro-router setup` writes with the static shortcuts' hrefs. */
    private const val STATIC_HREFS = "nitro_router_shortcut_hrefs"

    private const val NAVIGATION_SNAPSHOT = "nitro-router.navigation-snapshot"
    private const val NAVIGATION_SAVED_AT = "nitro-router.navigation-saved-at"
  }
}

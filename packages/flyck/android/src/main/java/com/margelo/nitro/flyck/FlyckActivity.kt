package com.margelo.nitro.flyck

import android.content.Intent
import android.os.Bundle
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import com.margelo.nitroui.runtime.NitroActivity

/**
 * The activity of a flyck app: Nitro UI's, plus the URLs the app is opened with, the
 * app state of its window, one per task, and its navigation state across a system-initiated close,
 * plus the events installed packages subscribe to through `FlyckActivityListener`, listed in the
 * app's generated `FlyckSubscribers.kt`. Adopt it by making the app's `MainActivity` extend it.
 */
open class FlyckActivity : NitroActivity() {
  /** The window's id, the one the router and `AppLifecycleStore` use: the activity's task id. */
  val windowId: String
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

  private val listeners: List<FlyckActivityListener>
    get() = FlyckSubscriberRegistry.activityListeners

  override fun onCreate(savedInstanceState: Bundle?) {
    HeadlessJs.prepare(this)
    // Recorded before the app starts, so the window's router follows this activity's state.
    AppLifecycleStore.connect(windowId)
    if (savedInstanceState == null) AppLifecycleStore.report(windowId, WindowState.INACTIVE)
    // The system hands back the saved-instance bundle only when it, not the user, closed the task.
    restoreNavigationState(savedInstanceState)
    lifecycle.addObserver(appStateObserver)
    for (listener in listeners) listener.onCreate(this, savedInstanceState)
    // Recorded before the app starts, so the router's first load can start at it. A recreated
    // activity keeps its runtime and its launch intent, which was already handed over.
    if (savedInstanceState == null) {
      IncomingUrlStore.beginLaunch(windowId)
      forward(intent)
    }
    super.onCreate(savedInstanceState)
  }

  override fun onPause() {
    for (listener in listeners) listener.onPause(this)
    super.onPause()
  }

  override fun onResume() {
    super.onResume()
    for (listener in listeners) listener.onResume(this)
  }

  override fun onTopResumedActivityChanged(isTopResumedActivity: Boolean) {
    super.onTopResumedActivityChanged(isTopResumedActivity)
    for (listener in listeners) listener.onTopResumedActivityChanged(this, isTopResumedActivity)
  }

  override fun onDestroy() {
    for (listener in listeners) listener.onDestroy(this)
    super.onDestroy()
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
    forward(intent)
    for (listener in listeners) listener.onNewIntent(this, intent)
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

  /** Hands an intent to the listeners first; one none of them consumes is routed here. */
  private fun forward(intent: Intent?) {
    if (intent == null || listeners.any { it.onIntent(this, intent) }) return
    when (intent.action) {
      Intent.ACTION_VIEW -> {
        // A view intent is an outside deep link and carries a full URL. A bare app path would skip
        // the routes' `linking` policy, which only shortcuts and Handoff may do.
        if (intent.data?.scheme.isNullOrEmpty()) return
        val url = intent.dataString ?: return
        IncomingUrlStore.receive(windowId, url)
      }
      SHORTCUT_ACTION -> {
        val href = intent.getStringExtra(HREF_EXTRA) ?: return
        if (fromThisApp(intent) || href in staticShortcutHrefs()) {
          IncomingUrlStore.receive(windowId, href, IncomingSource.SHORTCUT)
        }
      }
      WINDOW_ACTION -> if (fromThisApp(intent)) IncomingUrlStore.receive(windowId, intent.getStringExtra(HREF_EXTRA) ?: return)
    }
  }

  /**
   * The activity is exported, so any app can send it these actions. Intents this app built,
   * dynamic shortcuts and new windows, carry the install's secret.
   */
  fun fromThisApp(intent: Intent) = intent.getStringExtra(TOKEN_EXTRA) == InstallToken.value(this)

  /** The hrefs of the static shortcuts `flyck setup` wrote, which carry no secret. */
  private fun staticShortcutHrefs(): Set<String> {
    val id = resources.getIdentifier(STATIC_HREFS, "array", packageName)
    return if (id == 0) emptySet() else resources.getStringArray(id).toSet()
  }

  companion object {
    /** The intent action of flyck's shortcuts; `setup` writes it into static ones. */
    const val SHORTCUT_ACTION = "dev.flyck.SHORTCUT"
    // search-indexing — begin
    /** The intent action a search result opens its page with; the intent carries the install's secret. */
    const val SEARCH_ACTION = "dev.flyck.SEARCH"
    // search-indexing — end
    /** The intent action `openWindow` starts a new window's activity with. */
    const val WINDOW_ACTION = "dev.flyck.WINDOW"
    /** The intent extra holding the app href a shortcut or new window opens. */
    const val HREF_EXTRA = "href"
    /** The intent extra holding the install's secret on intents this app built. */
    const val TOKEN_EXTRA = "token"
    /** The string array `flyck setup` writes with the static shortcuts' hrefs. */
    private const val STATIC_HREFS = "flyck_shortcut_hrefs"

    private const val NAVIGATION_SNAPSHOT = "flyck.navigation-snapshot"
    private const val NAVIGATION_SAVED_AT = "flyck.navigation-saved-at"
  }
}

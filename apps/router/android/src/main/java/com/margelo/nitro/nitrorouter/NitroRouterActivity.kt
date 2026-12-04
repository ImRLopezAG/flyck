package com.margelo.nitro.nitrorouter

import android.content.Intent
import android.os.Bundle
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import com.margelo.nitroui.runtime.NitroActivity

/**
 * The activity of a nitro-router app: Nitro UI's, plus the URLs the app is opened with and the
 * app state of its window, one per task. Adopt it by making the app's `MainActivity` extend it.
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
    // Recorded before the app starts, so the window's router follows this activity's state.
    AppLifecycleStore.connect(windowId)
    if (savedInstanceState == null) AppLifecycleStore.report(windowId, WindowState.INACTIVE)
    lifecycle.addObserver(appStateObserver)
    // Recorded before the app starts, so the router's first load can start at it. A recreated
    // activity keeps its launch intent, which was already handed over.
    if (savedInstanceState == null) forward(intent)
    super.onCreate(savedInstanceState)
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
    forward(intent)
  }

  private fun forward(intent: Intent?) {
    if (intent?.action != Intent.ACTION_VIEW) return
    val url = intent.dataString ?: return
    IncomingUrlStore.receive(url)
  }
}

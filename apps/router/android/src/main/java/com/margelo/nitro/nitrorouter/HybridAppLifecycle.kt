package com.margelo.nitro.nitrorouter

import android.content.Intent
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callAndForget
import com.margelo.nitro.renderer.AndroidHost

/** Keeps each window's app state, which `NitroRouterActivity` forwards per task. */
internal object AppLifecycleStore {
  private val states = mutableMapOf<String, WindowState>()
  private val listeners = linkedMapOf<Int, (String, WindowState) -> Unit>()
  private var connecting = "main"
  private var nextId = 0

  @Synchronized
  fun connect(windowId: String) {
    connecting = windowId
  }

  fun report(windowId: String, state: WindowState) {
    val current: List<(String, WindowState) -> Unit>
    synchronized(this) {
      if (states[windowId] == state) return
      states[windowId] = state
      current = listeners.values.toList()
    }
    for (listener in current) listener(windowId, state)
  }

  @Synchronized fun connectingWindowId(): String = connecting

  @Synchronized fun state(windowId: String): WindowState = states[windowId] ?: WindowState.ACTIVE

  // notifications-routing — begin
  /** Whether a window is visible: active, or inactive behind a system dialog. */
  @Synchronized fun anyWindowOnScreen(): Boolean = states.values.any { it != WindowState.BACKGROUND }
  // notifications-routing — end

  @Synchronized
  fun add(listener: (String, WindowState) -> Unit): Int {
    val id = nextId++
    listeners[id] = listener
    return id
  }

  @Synchronized
  fun remove(id: Int) {
    listeners.remove(id)
  }
}

class HybridAppLifecycle : HybridAppLifecycleSpec() {
  override fun connectingWindowId(): String = AppLifecycleStore.connectingWindowId()

  override fun getState(windowId: String): WindowState = AppLifecycleStore.state(windowId)

  override fun addListener(listener: Callback<(windowId: String, state: WindowState) -> Unit>): AppStateSubscription {
    val id = AppLifecycleStore.add { windowId, state -> listener.callAndForget(windowId, state) }
    val remove: Callback<() -> Unit> =
      Callback.native {
        AppLifecycleStore.remove(id)
        Unit
      }
    return AppStateSubscription(remove)
  }

  /** A new document task beside the current one, in split screen where the device allows it. */
  override fun openWindow(href: String): Boolean {
    val context = AndroidHost.context
    val launch = context.packageManager.getLaunchIntentForPackage(context.packageName)?.component ?: return false
    val intent =
      Intent(NitroRouterActivity.WINDOW_ACTION)
        .setComponent(launch)
        .putExtra(NitroRouterActivity.HREF_EXTRA, href)
        .putExtra(NitroRouterActivity.TOKEN_EXTRA, InstallToken.value(context))
        .addFlags(
          Intent.FLAG_ACTIVITY_NEW_TASK or
            Intent.FLAG_ACTIVITY_NEW_DOCUMENT or
            Intent.FLAG_ACTIVITY_MULTIPLE_TASK or
            Intent.FLAG_ACTIVITY_LAUNCH_ADJACENT
        )
    context.startActivity(intent)
    return true
  }

  companion object : HybridAppLifecycleSpec.Companion {
    override fun constructor() = HybridAppLifecycle()
  }
}

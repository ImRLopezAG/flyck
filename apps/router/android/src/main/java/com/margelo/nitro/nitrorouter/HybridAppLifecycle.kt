package com.margelo.nitro.nitrorouter

import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callAndForget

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

/** nitro-router's native module: each window's app state. */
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

  companion object : HybridAppLifecycleSpec.Companion {
    override fun constructor() = HybridAppLifecycle()
  }
}

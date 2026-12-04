package com.margelo.nitro.nitrorouter

/**
 * Keeps each window's navigation snapshot for `NitroRouterActivity`: the latest one JavaScript
 * saved, which the saved-instance bundle carries, and the one the system restored at
 * launch.
 */
internal object NavigationStateStore {
  private val saved = mutableMapOf<String, String>()
  private val restored = mutableMapOf<String, SavedNavigationState>()

  @Synchronized
  fun save(windowId: String, snapshot: String) {
    saved[windowId] = snapshot
  }

  @Synchronized fun snapshot(windowId: String): String? = saved[windowId]

  @Synchronized
  fun restore(windowId: String, state: SavedNavigationState) {
    restored[windowId] = state
  }

  // Kept, so a JavaScript reload in development restores it again, as it does the launch URL.
  @Synchronized fun takeRestored(windowId: String): SavedNavigationState? = restored[windowId]
}

/** nitro-router's native module: each window's navigation snapshot. */
class HybridNavigationState : HybridNavigationStateSpec() {
  override fun save(windowId: String, snapshot: String) = NavigationStateStore.save(windowId, snapshot)

  override fun takeRestored(windowId: String): SavedNavigationState? = NavigationStateStore.takeRestored(windowId)

  companion object : HybridNavigationStateSpec.Companion {
    override fun constructor() = HybridNavigationState()
  }
}

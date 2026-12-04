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

  /** The next launch restores the window's latest snapshot, or nothing. */
  @Synchronized
  fun prepareRelaunch(windowId: String, restore: Boolean) {
    val snapshot = saved[windowId]
    if (restore && snapshot != null) {
      restored[windowId] = SavedNavigationState(snapshot, System.currentTimeMillis().toDouble())
    } else {
      restored.remove(windowId)
    }
  }

  // Kept, so a JavaScript reload in development restores it again, as it does the launch URL.
  @Synchronized fun takeRestored(windowId: String): SavedNavigationState? = restored[windowId]
}

class HybridNavigationState : HybridNavigationStateSpec() {
  override fun save(windowId: String, snapshot: String) = NavigationStateStore.save(windowId, snapshot)

  override fun prepareRelaunch(windowId: String, restore: Boolean) =
    NavigationStateStore.prepareRelaunch(windowId, restore)

  override fun takeRestored(windowId: String): SavedNavigationState? = NavigationStateStore.takeRestored(windowId)

  companion object : HybridNavigationStateSpec.Companion {
    override fun constructor() = HybridNavigationState()
  }
}

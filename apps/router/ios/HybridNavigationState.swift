internal import Foundation
internal import NitroModules

/// Keeps each window's navigation snapshot for `NitroRouterSceneDelegate`: the latest one
/// JavaScript saved, which the scene's restoration activity carries, and the one the system
/// restored at launch.
final class NavigationStateStore {
  static let shared = NavigationStateStore()

  private let lock = NSLock()
  private var saved: [String: String] = [:]
  private var restored: [String: SavedNavigationState] = [:]

  func save(_ windowId: String, _ snapshot: String) {
    lock.lock()
    saved[windowId] = snapshot
    lock.unlock()
  }

  func snapshot(of windowId: String) -> String? {
    lock.lock()
    defer { lock.unlock() }
    return saved[windowId]
  }

  func restore(_ windowId: String, _ state: SavedNavigationState) {
    lock.lock()
    restored[windowId] = state
    lock.unlock()
  }

  /// The next launch restores the window's latest snapshot, or nothing.
  func prepareRelaunch(_ windowId: String, restore: Bool) {
    lock.lock()
    if restore, let snapshot = saved[windowId] {
      restored[windowId] = SavedNavigationState(snapshot: snapshot, savedAt: Date().timeIntervalSince1970 * 1000)
    } else {
      restored.removeValue(forKey: windowId)
    }
    lock.unlock()
  }

  func takeRestored(_ windowId: String) -> SavedNavigationState? {
    lock.lock()
    defer { lock.unlock() }
    // Kept, so a JavaScript reload in development restores it again, as it does the launch URL.
    return restored[windowId]
  }
}

final class HybridNavigationState: HybridNavigationStateSpec {
  func save(windowId: String, snapshot: String) throws {
    NavigationStateStore.shared.save(windowId, snapshot)
  }

  func prepareRelaunch(windowId: String, restore: Bool) throws {
    NavigationStateStore.shared.prepareRelaunch(windowId, restore: restore)
  }

  func takeRestored(windowId: String) throws -> SavedNavigationState? {
    NavigationStateStore.shared.takeRestored(windowId)
  }
}

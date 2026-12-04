internal import Foundation
internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

/// Keeps each window's app state, which `NitroRouterSceneDelegate` forwards per scene.
final class AppLifecycleStore {
  static let shared = AppLifecycleStore()

  private let lock = NSLock()
  private var states: [String: WindowState] = [:]
  private var connecting = "main"
  private var listeners: [UUID: (String, WindowState) -> Void] = [:]

  func connect(_ windowId: String) {
    lock.lock()
    connecting = windowId
    lock.unlock()
  }

  func report(_ windowId: String, _ state: WindowState) {
    lock.lock()
    let changed = states[windowId] != state
    states[windowId] = state
    let current = Array(listeners.values)
    lock.unlock()
    guard changed else { return }
    for listener in current { listener(windowId, state) }
  }

  func connectingWindowId() -> String {
    lock.lock()
    defer { lock.unlock() }
    return connecting
  }

  func state(of windowId: String) -> WindowState {
    lock.lock()
    defer { lock.unlock() }
    return states[windowId] ?? .active
  }

  func add(_ listener: @escaping (String, WindowState) -> Void) -> UUID {
    let id = UUID()
    lock.lock()
    listeners[id] = listener
    lock.unlock()
    return id
  }

  func remove(_ id: UUID) {
    lock.lock()
    listeners.removeValue(forKey: id)
    lock.unlock()
  }
}

final class HybridAppLifecycle: HybridAppLifecycleSpec {
  func connectingWindowId() throws -> String {
    AppLifecycleStore.shared.connectingWindowId()
  }

  func getState(windowId: String) throws -> WindowState {
    AppLifecycleStore.shared.state(of: windowId)
  }

  func addListener(listener: any Callback<(String, WindowState), Void>) throws -> AppStateSubscription {
    let id = AppLifecycleStore.shared.add { windowId, state in
      do {
        try listener.callSync(windowId, state)
      } catch {
        UIErrorHandler.report(error)
      }
    }
    return AppStateSubscription(remove: .native { AppLifecycleStore.shared.remove(id) })
  }

  func openWindow(href: String) throws -> Bool {
    guard UIApplication.shared.supportsMultipleScenes else { return false }
    let activity = NSUserActivity(activityType: RouterActivityKeys.windowActivityType)
    activity.userInfo = [RouterActivityKeys.href: href]
    DispatchQueue.main.async {
      UIApplication.shared.requestSceneSessionActivation(nil, userActivity: activity, options: nil) { error in
        UIErrorHandler.report(error)
      }
    }
    return true
  }
}

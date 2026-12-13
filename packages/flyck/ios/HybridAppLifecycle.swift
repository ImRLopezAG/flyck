public import Foundation
internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

/// Keeps each window's app state, which `FlyckSceneDelegate` forwards per scene.
public final class AppLifecycleStore {
  public static let shared = AppLifecycleStore()

  private let lock = NSLock()
  private var states: [String: WindowState] = [:]
  private var connecting = "main"
  private var listeners: [UUID: (String, WindowState) -> Void] = [:]

  public func connect(_ windowId: String) {
    lock.lock()
    connecting = windowId
    lock.unlock()
  }

  public func report(_ windowId: String, _ state: WindowState) {
    lock.lock()
    let changed = states[windowId] != state
    states[windowId] = state
    let current = Array(listeners.values)
    lock.unlock()
    guard changed else { return }
    for listener in current { listener(windowId, state) }
  }

  public func connectingWindowId() -> String {
    lock.lock()
    defer { lock.unlock() }
    return connecting
  }

  public func state(of windowId: String) -> WindowState {
    lock.lock()
    defer { lock.unlock() }
    return states[windowId] ?? .active
  }

  public func add(_ listener: @escaping (String, WindowState) -> Void) -> UUID {
    let id = UUID()
    lock.lock()
    listeners[id] = listener
    lock.unlock()
    return id
  }

  public func remove(_ id: UUID) {
    lock.lock()
    listeners.removeValue(forKey: id)
    lock.unlock()
  }
}

final class HybridAppLifecycle: HybridAppLifecycleSpec {
  /// Removes this runtime's listeners from the shared stores when the runtime releases this object.
  private let runtimeListeners = RuntimeListeners()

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
    // Also removed when the runtime that made this object closes, so a reload leaves no listener behind.
    let dispose = runtimeListeners.add { AppLifecycleStore.shared.remove(id) }
    return AppStateSubscription(remove: .native { dispose() })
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

internal import Foundation
internal import NitroModules
internal import UIKit
internal import NitroUIRenderer

/// Watches the accessibility settings UIKit reports, once for the app's lifetime.
final class AccessibilityStore {
  static let shared = AccessibilityStore()

  private let lock = NSLock()
  private var listeners: [UUID: (AccessibilityState) -> Void] = [:]
  private var observers: [NSObjectProtocol] = []
  private var last: AccessibilityState

  private init() {
    last = Self.read()
    let names: [Notification.Name] = [
      UIAccessibility.voiceOverStatusDidChangeNotification,
      UIAccessibility.reduceMotionStatusDidChangeNotification,
      UIAccessibility.boldTextStatusDidChangeNotification,
      UIContentSizeCategory.didChangeNotification,
    ]
    for name in names {
      // These are posted on the main thread.
      observers.append(NotificationCenter.default.addObserver(forName: name, object: nil, queue: nil) { [weak self] _ in
        self?.refresh()
      })
    }
  }

  /// The font scale as the body text style scales: 1 at the default content size.
  private static func fontScale() -> Double {
    let reference: CGFloat = 100
    return Double(UIFontMetrics(forTextStyle: .body).scaledValue(for: reference) / reference)
  }

  private static func read() -> AccessibilityState {
    AccessibilityState(
      screenReader: UIAccessibility.isVoiceOverRunning,
      reduceMotion: UIAccessibility.isReduceMotionEnabled,
      boldText: UIAccessibility.isBoldTextEnabled,
      fontScale: fontScale()
    )
  }

  private func refresh() {
    let next = Self.read()
    lock.lock()
    let changed =
      last.screenReader != next.screenReader || last.reduceMotion != next.reduceMotion
      || last.boldText != next.boldText || last.fontScale != next.fontScale
    last = next
    let receivers = Array(listeners.values)
    lock.unlock()
    guard changed else { return }
    for receiver in receivers { receiver(next) }
  }

  func state() -> AccessibilityState {
    // A read on the main thread keeps the answer current even before a notification arrives.
    lock.lock()
    defer { lock.unlock() }
    return last
  }

  func add(_ listener: @escaping (AccessibilityState) -> Void) -> UUID {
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

final class HybridRouterAccessibility: HybridRouterAccessibilitySpec {
  /// Removes this runtime's listeners from the shared stores when the runtime releases this object.
  private let runtimeListeners = RuntimeListeners()

  func setElement(view: any HybridViewSpec, label: String, hint: String, button: Bool) throws {
    guard let nitroView = view as? any View else { return }
    let element: UIView = nitroView.view
    DispatchQueue.main.async {
      element.isAccessibilityElement = !label.isEmpty
      element.accessibilityLabel = label.isEmpty ? nil : label
      element.accessibilityHint = hint.isEmpty ? nil : hint
      element.accessibilityTraits = button ? .button : .none
    }
  }

  func getState() throws -> AccessibilityState {
    AccessibilityStore.shared.state()
  }

  func addListener(listener: any Callback<(AccessibilityState), Void>) throws -> AccessibilitySubscription {
    let id = AccessibilityStore.shared.add { state in listener.callAndForget(state) }
    // Also removed when the runtime that made this object closes, so a reload leaves no listener behind.
    let dispose = runtimeListeners.add { AccessibilityStore.shared.remove(id) }
    return AccessibilitySubscription(remove: .native { dispose() })
  }

  /// Row accessibility actions need no bookkeeping on iOS.
  func trackedActionTargets() throws -> Double { 0 }

  func moveFocus(target: String, announcement: String, custom: Bool) throws {
    // The router commits before UIKit finishes showing the screen, so wait for the transition.
    DispatchQueue.main.async {
      guard UIAccessibility.isVoiceOverRunning else { return }
      let top = Self.visibleController()
      if let coordinator = top?.transitionCoordinator {
        coordinator.animate(alongsideTransition: nil) { _ in
          Self.focus(target, announcement, custom)
        }
      } else {
        // A push the router has not handed to UIKit yet starts on the next turn.
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.1) { Self.focus(target, announcement, custom) }
      }
    }
  }

  /// The screen the user sees: the topmost presented controller's own visible child.
  private static func visibleController() -> UIViewController? {
    var top = topViewController()
    while true {
      if let navigation = top as? UINavigationController, let visible = navigation.topViewController {
        top = visible
      } else if let tabs = top as? UITabBarController, let selected = tabs.selectedViewController {
        top = selected
      } else {
        return top
      }
    }
  }

  private static func focus(_ target: String, _ announcement: String, _ custom: Bool) {
    guard UIAccessibility.isVoiceOverRunning else { return }
    let screen = visibleController()
    let bar = screen?.navigationController?.navigationBar
    let barShows = bar != nil && screen?.navigationController?.isNavigationBarHidden == false
    switch target {
    case "header":
      UIAccessibility.post(notification: .screenChanged, argument: barShows ? bar : screen?.view)
    case "firstElement":
      UIAccessibility.post(notification: .screenChanged, argument: screen?.view)
    default:
      break
    }
    // Focusing the visible header already reads its title.
    let readsTitle = target == "header" && barShows && !custom
    if !announcement.isEmpty && !readsTitle {
      UIAccessibility.post(notification: .announcement, argument: announcement)
    }
  }
}

/// The view controller on top of the key window: the root, or what it presents, still showing.
func topViewController() -> UIViewController? {
  let window = UIApplication.shared.connectedScenes
    .compactMap { ($0 as? UIWindowScene)?.keyWindow }
    .first
  var top = window?.rootViewController
  while let presented = top?.presentedViewController, !presented.isBeingDismissed { top = presented }
  return top
}

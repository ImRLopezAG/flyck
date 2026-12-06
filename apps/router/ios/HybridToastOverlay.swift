internal import Foundation
internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

/// A window above the alert level whose empty areas let touches through to the app beneath: only
/// a view with a gesture recognizer, such as a toast, or a view inside one, takes a touch.
final class ToastPassthroughWindow: UIWindow {
  override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
    guard let hit = super.hitTest(point, with: event) else { return nil }
    var view: UIView? = hit
    while let current = view, current !== self {
      if !(current.gestureRecognizers ?? []).isEmpty { return hit }
      view = current.superview
    }
    return nil
  }
}

/// Each toast position's React root, in its own pass-through window above every navigator, modal
/// and sheet of the active scene. The window never becomes key, so the keyboard stays with the app.
final class HybridToastOverlay: HybridToastOverlaySpec {
  private var windows: [String: ToastPassthroughWindow] = [:]

  var fillsScreen: Bool { true }

  func show(position: String, controller: any HybridViewControllerSpec) throws {
    guard let hybrid = controller as? HybridViewController else {
      throw RuntimeError("The toast overlay needs a Nitro UI view controller.")
    }
    if let window = windows[position] {
      window.isHidden = false
      return
    }
    guard let scene = Self.activeScene() else { throw RuntimeError("The toast overlay needs a connected window scene.") }
    let window = ToastPassthroughWindow(windowScene: scene)
    window.windowLevel = .alert + 1
    window.backgroundColor = .clear
    window.rootViewController = hybrid.viewController
    hybrid.viewController.view.backgroundColor = .clear
    window.isHidden = false
    windows[position] = window
  }

  func setContentHeight(position: String, height: Double) throws {}

  func hide(position: String) throws {
    windows[position]?.isHidden = true
  }

  func showSnackbar(
    request: SnackbarRequest,
    onAction: any Callback<(), Void>,
    onDismiss: any Callback<(), Void>
  ) throws -> SnackbarHandle? {
    nil
  }

  func playHaptic(kind: String) throws {
    let type: UINotificationFeedbackGenerator.FeedbackType =
      switch kind {
      case "error": .error
      case "warning": .warning
      default: .success
      }
    UINotificationFeedbackGenerator().notificationOccurred(type)
  }

  func bottomObstruction() throws -> Double {
    var result = 0.0
    let read = {
      // The app's own window, not the overlay's: the safe area of the screen on top includes its
      // tab bar, toolbar and bottom search bar.
      guard let scene = Self.activeScene(),
            let window = scene.windows.first(where: { !($0 is ToastPassthroughWindow) && $0.isKeyWindow })
              ?? scene.windows.first(where: { !($0 is ToastPassthroughWindow) }),
            var top = window.rootViewController else { return }
      while let next = top.presentedViewController, !next.isBeingDismissed { top = next }
      while true {
        if let navigation = top as? UINavigationController, let visible = navigation.visibleViewController { top = visible }
        else if let tabs = top as? UITabBarController, let selected = tabs.selectedViewController { top = selected }
        else { break }
      }
      let view = top.view!
      let bottom = view.convert(view.bounds, to: window).maxY
      result = Double(window.bounds.height - bottom + view.safeAreaInsets.bottom)
      // iOS 26 floats its bottom search bar and toolbars over the content, outside the safe area,
      // so the bars in the lower half of the window are measured too.
      var queue: [UIView] = [window]
      while !queue.isEmpty {
        let next = queue.removeFirst()
        if next.isHidden || next.alpha < 0.01 { continue }
        if next is UISearchBar || next is UIToolbar || next is UITabBar || next is UISearchTextField {
          let frame = next.convert(next.bounds, to: window)
          if frame.minY > window.bounds.height / 2, frame.height > 0 {
            // Its glass reaches a little past the bar's frame, so the toast keeps the system's gap above it.
            result = max(result, Double(window.bounds.height - frame.minY) + 8)
          }
          continue
        }
        queue.append(contentsOf: next.subviews)
      }
    }
    if Thread.isMainThread { read() } else { DispatchQueue.main.sync(execute: read) }
    return result
  }

  func announce(text: String) throws {
    UIAccessibility.post(notification: .announcement, argument: text)
  }

  private static func activeScene() -> UIWindowScene? {
    let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
    return scenes.first { $0.activationState == .foregroundActive } ?? scenes.first
  }
}

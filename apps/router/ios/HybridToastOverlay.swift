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

  func announce(text: String) throws {
    UIAccessibility.post(notification: .announcement, argument: text)
  }

  private static func activeScene() -> UIWindowScene? {
    let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
    return scenes.first { $0.activationState == .foregroundActive } ?? scenes.first
  }
}

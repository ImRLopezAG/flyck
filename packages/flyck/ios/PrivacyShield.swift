internal import Foundation
public import UIKit
public final class PrivacyShield {
  public static let shared = PrivacyShield()
  private var lockEnabled = false
  private var screenHidesSwitcher = false
  private var covers: [ObjectIdentifier: (view: UIView, byLock: Bool)] = [:]

  /// The biometric lock's reason.
  public func setEnabled(_ on: Bool) {
    DispatchQueue.main.async {
      self.lockEnabled = on
      if on {
        // A cover already up for a screen now also guards the lock.
        for key in self.covers.keys { self.covers[key]?.byLock = true }
      } else {
        self.removeLockCovers()
      }
    }
  }

  /// The visible screen's reason; it never changes what the lock asked for.
  public func setScreenHidesSwitcher(_ on: Bool) {
    DispatchQueue.main.async { self.screenHidesSwitcher = on }
  }

  /// Called on the main thread when a scene resigns active.
  public func cover(_ scene: UIScene) {
    guard lockEnabled || screenHidesSwitcher, let scene = scene as? UIWindowScene else { return }
    for window in scene.windows where covers[ObjectIdentifier(window)] == nil {
      let cover = UIView(frame: window.bounds)
      cover.autoresizingMask = [.flexibleWidth, .flexibleHeight]
      cover.backgroundColor = .systemBackground
      let blur = UIVisualEffectView(effect: UIBlurEffect(style: .systemThickMaterial))
      blur.frame = cover.bounds
      blur.autoresizingMask = [.flexibleWidth, .flexibleHeight]
      cover.addSubview(blur)
      cover.accessibilityElementsHidden = true
      window.addSubview(cover)
      covers[ObjectIdentifier(window)] = (cover, lockEnabled)
    }
  }

  /// Called on the main thread when a scene is active again: a screen's cover goes, the lock's stays.
  public func uncoverScreen(_ scene: UIScene) {
    for (key, entry) in covers where !entry.byLock {
      entry.view.removeFromSuperview()
      covers.removeValue(forKey: key)
    }
  }

  public func release() {
    DispatchQueue.main.async { self.removeLockCovers() }
  }

  /// Removes the lock's covers. While the app is not active a screen that hides itself keeps one.
  private func removeLockCovers() {
    for (key, entry) in covers where entry.byLock {
      if screenHidesSwitcher && UIApplication.shared.applicationState != .active {
        covers[key]?.byLock = false
      } else {
        entry.view.removeFromSuperview()
        covers.removeValue(forKey: key)
      }
    }
  }
}

/// While the app is locked, an opaque window above every window of each scene: above sheets and
/// modals UIKit presents, alerts and the toast windows. It takes the keyboard from any field
/// under it and keeps it until the unlock.
public final class LockCover {
  public static let shared = LockCover()
  private var windows: [UIWindow] = []
  private var previousKey: UIWindow?
  /// The app's windows under the cover, with whether VoiceOver could reach them before.
  private var hiddenFromAccessibility: [(window: UIWindow, wasHidden: Bool)] = []

  public func show(title: String, action: String, dark: Bool, onUnlock: @escaping () -> Void) {
    DispatchQueue.main.async {
      self.hideNow()
      let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
      for scene in scenes {
        for window in scene.windows where window.isKeyWindow {
          self.previousKey = window
        }
        for window in scene.windows {
          window.endEditing(true)
          // A modal view only scopes VoiceOver within its own window: hide the app beneath.
          self.hiddenFromAccessibility.append((window, window.accessibilityElementsHidden))
          window.accessibilityElementsHidden = true
        }
        let window = UIWindow(windowScene: scene)
        // Toasts sit at `.alert + 1`.
        window.windowLevel = .alert + 2
        window.overrideUserInterfaceStyle = dark ? .dark : .light
        window.rootViewController = LockCoverController(title: title, action: action, onUnlock: onUnlock)
        window.makeKeyAndVisible()
        self.windows.append(window)
      }
      UIAccessibility.post(notification: .screenChanged, argument: nil)
    }
  }

  public func hide() {
    DispatchQueue.main.async { self.hideNow() }
  }

  private func hideNow() {
    guard !windows.isEmpty else { return }
    for window in windows {
      window.isHidden = true
      window.rootViewController = nil
    }
    windows.removeAll()
    for entry in hiddenFromAccessibility { entry.window.accessibilityElementsHidden = entry.wasHidden }
    hiddenFromAccessibility.removeAll()
    UIAccessibility.post(notification: .screenChanged, argument: nil)
    previousKey?.makeKey()
    previousKey = nil
  }
}

private final class LockCoverController: UIViewController {
  private let titleText: String
  private let actionText: String
  private let onUnlock: () -> Void

  init(title: String, action: String, onUnlock: @escaping () -> Void) {
    self.titleText = title
    self.actionText = action
    self.onUnlock = onUnlock
    super.init(nibName: nil, bundle: nil)
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) { fatalError("init(coder:) is not supported") }

  override func viewDidLoad() {
    super.viewDidLoad()
    view.backgroundColor = .systemBackground
    view.accessibilityViewIsModal = true
    let label = UILabel()
    label.text = titleText
    label.font = .preferredFont(forTextStyle: .title2).withTraits(.traitBold)
    label.adjustsFontForContentSizeCategory = true
    label.textAlignment = .center
    label.numberOfLines = 0
    label.accessibilityTraits = .header
    var configuration = UIButton.Configuration.filled()
    configuration.title = actionText
    configuration.buttonSize = .large
    let button = UIButton(configuration: configuration, primaryAction: UIAction { [weak self] _ in self?.onUnlock() })
    let stack = UIStackView(arrangedSubviews: [label, button])
    stack.axis = .vertical
    stack.alignment = .center
    stack.spacing = 24
    stack.translatesAutoresizingMaskIntoConstraints = false
    view.addSubview(stack)
    NSLayoutConstraint.activate([
      stack.centerYAnchor.constraint(equalTo: view.safeAreaLayoutGuide.centerYAnchor),
      stack.leadingAnchor.constraint(equalTo: view.layoutMarginsGuide.leadingAnchor),
      stack.trailingAnchor.constraint(equalTo: view.layoutMarginsGuide.trailingAnchor),
    ])
  }
}

private extension UIFont {
  func withTraits(_ traits: UIFontDescriptor.SymbolicTraits) -> UIFont {
    guard let descriptor = fontDescriptor.withSymbolicTraits(traits) else { return self }
    return UIFont(descriptor: descriptor, size: 0)
  }
}

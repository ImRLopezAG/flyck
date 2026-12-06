internal import Foundation
internal import LocalAuthentication
internal import NitroModules
internal import Security
public import UIKit

/// Face ID, Touch ID and Optic ID through LocalAuthentication.
enum Biometrics {
  static func status() -> BiometricStatusInfo {
    let context = LAContext()
    var error: NSError?
    let ok = context.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: &error)
    let code = error.map { LAError.Code(rawValue: $0.code) } ?? nil
    let enrolled = ok || code == .biometryLockout
    let available = enrolled || code == .biometryNotEnrolled
    return BiometricStatusInfo(available: available, enrolled: enrolled, kind: kind(context.biometryType))
  }

  static func kind(_ type: LABiometryType) -> BiometricKind {
    switch type {
    case .faceID: return .faceid
    case .touchID: return .touchid
    case .none: return .none
    default:
      // Optic ID reads the iris.
      return .iris
    }
  }

  static func outcome(_ error: Error) -> BiometricOutcome {
    guard let error = error as? LAError else { return .cancel }
    switch error.code {
    case .biometryLockout: return .lockout
    case .biometryNotAvailable, .biometryNotEnrolled, .passcodeNotSet: return .unavailable
    // Cancels, a failed match after the system's retries, and the fallback button.
    default: return .cancel
    }
  }

  static func authenticate(prompt: String, allowDeviceCredential: Bool) async -> BiometricOutcome {
    let context = LAContext()
    let policy: LAPolicy = allowDeviceCredential ? .deviceOwnerAuthentication : .deviceOwnerAuthenticationWithBiometrics
    // Without the passcode, the fallback button would only cancel; hide it.
    if !allowDeviceCredential { context.localizedFallbackTitle = "" }
    do {
      return try await context.evaluatePolicy(policy, localizedReason: prompt) ? .success : .cancel
    } catch {
      return outcome(error)
    }
  }
}

/// Items behind biometrics: a Keychain item whose access control needs the current enrollment
/// (or the passcode, when allowed), and a plain marker that tells a missing item from an
/// invalidated one.
enum ProtectedItems {
  static let service = "flyck.secure.protected"
  static let markers = "flyck.secure.protected-marker"

  static func query(_ key: String, _ service: String) -> [String: Any] {
    [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service, kSecAttrAccount as String: key]
  }

  static func set(_ key: String, _ value: String, allowDeviceCredential: Bool) throws {
    var error: Unmanaged<CFError>?
    let flags: SecAccessControlCreateFlags = allowDeviceCredential ? .userPresence : .biometryCurrentSet
    guard
      let access = SecAccessControlCreateWithFlags(
        nil, kSecAttrAccessibleWhenPasscodeSetThisDeviceOnly, flags, &error)
    else {
      throw RuntimeError("secureStore: biometric protection is unavailable (\(String(describing: error?.takeRetainedValue()))).")
    }
    // An item's access control cannot be updated, so it is replaced.
    SecItemDelete(query(key, service) as CFDictionary)
    var item = query(key, service)
    item[kSecValueData as String] = Data(value.utf8)
    item[kSecAttrAccessControl as String] = access
    let status = SecItemAdd(item as CFDictionary, nil)
    guard status == errSecSuccess else {
      throw RuntimeError("secureStore: writing protected \"\(key)\" failed (\(status)).")
    }
    SecItemDelete(query(key, markers) as CFDictionary)
    var marker = query(key, markers)
    marker[kSecValueData as String] = Data("1".utf8)
    marker[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
    SecItemAdd(marker as CFDictionary, nil)
  }

  static func hasMarker(_ key: String) -> Bool {
    SecItemCopyMatching(query(key, markers) as CFDictionary, nil) == errSecSuccess
  }

  static func get(_ key: String, prompt: String) -> ProtectedRead {
    let marked = hasMarker(key)
    if !marked { return ProtectedRead(outcome: .missing, value: nil) }
    let context = LAContext()
    context.localizedReason = prompt
    var error: NSError?
    if !context.canEvaluatePolicy(.deviceOwnerAuthentication, error: &error),
      let code = error.map({ LAError.Code(rawValue: $0.code) }) ?? nil, code == .biometryLockout
    {
      return ProtectedRead(outcome: .lockout, value: nil)
    }
    var query = query(key, service)
    query[kSecReturnData as String] = true
    query[kSecMatchLimit as String] = kSecMatchLimitOne
    query[kSecUseAuthenticationContext as String] = context
    var result: CFTypeRef?
    let status = SecItemCopyMatching(query as CFDictionary, &result)
    switch status {
    case errSecSuccess:
      guard let data = result as? Data, let value = String(data: data, encoding: .utf8) else {
        return ProtectedRead(outcome: .invalidated, value: nil)
      }
      return ProtectedRead(outcome: .success, value: value)
    case errSecUserCanceled:
      return ProtectedRead(outcome: .cancel, value: nil)
    case errSecAuthFailed:
      // A failed match, unless biometrics locked out meanwhile.
      var lockout: NSError?
      _ = LAContext().canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: &lockout)
      let locked = lockout.map { LAError.Code(rawValue: $0.code) == .biometryLockout } ?? false
      return ProtectedRead(outcome: locked ? .lockout : .cancel, value: nil)
    case errSecItemNotFound:
      // The marker is there but the item is not: a new enrollment removed it.
      delete(key)
      return ProtectedRead(outcome: .invalidated, value: nil)
    case errSecNotAvailable, errSecInteractionNotAllowed:
      return ProtectedRead(outcome: .unavailable, value: nil)
    default:
      return ProtectedRead(outcome: .invalidated, value: nil)
    }
  }

  static func delete(_ key: String) {
    SecItemDelete(query(key, service) as CFDictionary)
    SecItemDelete(query(key, markers) as CFDictionary)
  }
}

/// Covers each window as its scene leaves the foreground, before the system takes the app
/// switcher snapshot. Two reasons ask for it, and each owns what it put up: the biometric lock
/// keeps its cover until JavaScript releases it, once the lock screen shows or the app turned
/// out not to need locking; a screen that hides itself in the switcher has its cover removed
/// when the scene is active again.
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

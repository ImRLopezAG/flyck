internal import Foundation
internal import LocalAuthentication
internal import NitroModules
internal import Security
internal import UIKit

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
  static let service = "nitro-router.secure.protected"
  static let markers = "nitro-router.secure.protected-marker"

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

/// While on, covers each window as its scene leaves the foreground, before the system takes
/// the app switcher snapshot. The cover stays until JavaScript releases it, once the lock
/// screen shows or the app turned out not to need locking.
final class PrivacyShield {
  static let shared = PrivacyShield()
  private var enabled = false
  private var covers: [ObjectIdentifier: UIView] = [:]

  func setEnabled(_ on: Bool) {
    DispatchQueue.main.async {
      self.enabled = on
      if !on { self.removeAll() }
    }
  }

  /// Called on the main thread by `NitroRouterSceneDelegate` when a scene resigns active.
  func cover(_ scene: UIScene) {
    guard enabled, let scene = scene as? UIWindowScene else { return }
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
      covers[ObjectIdentifier(window)] = cover
    }
  }

  func release() {
    DispatchQueue.main.async { self.removeAll() }
  }

  private func removeAll() {
    for cover in covers.values { cover.removeFromSuperview() }
    covers.removeAll()
  }
}

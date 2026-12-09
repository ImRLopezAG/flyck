internal import Flyck
internal import AuthenticationServices
internal import Foundation
internal import NitroModules
internal import Security
internal import UIKit

/** Keychain items under one service, readable after the first unlock so background tasks can refresh tokens. */
private enum SecureItems {
  static let service = "flyck.secure"

  static func query(_ key: String) -> [String: Any] {
    [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service, kSecAttrAccount as String: key]
  }

  static func get(_ key: String) throws -> String? {
    var query = query(key)
    query[kSecReturnData as String] = true
    query[kSecMatchLimit as String] = kSecMatchLimitOne
    var result: CFTypeRef?
    let status = SecItemCopyMatching(query as CFDictionary, &result)
    #if targetEnvironment(simulator)
      if status == errSecMissingEntitlement { return SimulatorItems.get(key) }
      SimulatorItems.discard()
    #endif
    if status == errSecItemNotFound { return nil }
    guard status == errSecSuccess, let data = result as? Data else {
      throw RuntimeError("secureStore: reading \"\(key)\" failed (\(status)).")
    }
    return String(data: data, encoding: .utf8)
  }

  static func set(_ key: String, _ value: String) throws {
    let data = Data(value.utf8)
    let attributes: [String: Any] = [
      kSecValueData as String: data,
      kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly,
    ]
    var status = SecItemUpdate(query(key) as CFDictionary, attributes as CFDictionary)
    if status == errSecItemNotFound {
      status = SecItemAdd(query(key).merging(attributes) { $1 } as CFDictionary, nil)
    }
    #if targetEnvironment(simulator)
      if status == errSecMissingEntitlement { return try SimulatorItems.set(key, value) }
      SimulatorItems.discard()
    #endif
    guard status == errSecSuccess else { throw RuntimeError("secureStore: writing \"\(key)\" failed (\(status)).") }
  }

  static func delete(_ key: String) throws {
    let status = SecItemDelete(query(key) as CFDictionary)
    #if targetEnvironment(simulator)
      if status == errSecMissingEntitlement { return try SimulatorItems.set(key, nil) }
      SimulatorItems.discard()
    #endif
    guard status == errSecSuccess || status == errSecItemNotFound else {
      throw RuntimeError("secureStore: deleting \"\(key)\" failed (\(status)).")
    }
  }
}

#if targetEnvironment(simulator)
  /**
   * nitro-ui builds simulator apps with CODE_SIGNING_ALLOWED=NO, so the app has no keychain entitlement
   * and every SecItem call returns errSecMissingEntitlement (-34018). Only then, and only in simulator
   * builds, items live in a file in the app's sandbox so sign-in can be developed and tested. Device
   * builds never compile this.
   */
  private enum SimulatorItems {
    static let lock = NSLock()
    nonisolated(unsafe) static var discarded = false
    static var file: URL {
      FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        .appendingPathComponent("flyck-secure-simulator.json")
    }

    static func load() -> [String: String] {
      guard let data = try? Data(contentsOf: file) else { return [:] }
      return (try? JSONDecoder().decode([String: String].self, from: data)) ?? [:]
    }

    static func get(_ key: String) -> String? {
      lock.lock()
      defer { lock.unlock() }
      return load()[key]
    }

    static func set(_ key: String, _ value: String?) throws {
      lock.lock()
      defer { lock.unlock() }
      var items = load()
      items[key] = value
      try FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
      try JSONEncoder().encode(items).write(to: file, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
      discarded = false
    }

    /** The Keychain answered, so the build is signed now: drop the stale file so no token outlives it. */
    static func discard() {
      lock.lock()
      defer { lock.unlock() }
      if discarded { return }
      discarded = true
      try? FileManager.default.removeItem(at: file)
    }
  }
#endif

/** Anchors the sign-in sheet on the app's key window. */
private final class AuthPresentation: NSObject, ASWebAuthenticationPresentationContextProviding {
  func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
    let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
    let windows = scenes.flatMap(\.windows)
    return windows.first(where: \.isKeyWindow) ?? windows.first ?? ASPresentationAnchor()
  }
}

private final class AuthHTTPDelegate: NSObject, URLSessionTaskDelegate {
  func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
    completionHandler(nil)
  }
}

final class HybridAuthNative: HybridAuthNativeSpec {
  private let presentation = AuthPresentation()
  /** The running session; the system shows one at a time. */
  private var session: ASWebAuthenticationSession?

  func request(url: String, method: String, headers: String, body: String?) throws -> any Promise<String> {
    let promise = Promise_swift__String.pending()
    guard let target = URL(string: url), ["https", "http"].contains(target.scheme ?? "") else {
      throw RuntimeError("Auth request failed.")
    }
    var request = URLRequest(url: target)
    request.httpMethod = method
    request.httpBody = body?.data(using: .utf8)
    request.allHTTPHeaderFields = try JSONSerialization.jsonObject(with: Data(headers.utf8)) as? [String: String]
    request.httpShouldHandleCookies = false
    let config = URLSessionConfiguration.ephemeral
    config.httpCookieStorage = nil
    config.httpShouldSetCookies = false
    config.urlCache = nil
    config.timeoutIntervalForRequest = 30
    let session = URLSession(configuration: config, delegate: AuthHTTPDelegate(), delegateQueue: nil)
    session.dataTask(with: request) { data, response, error in
      defer { session.finishTasksAndInvalidate() }
      guard error == nil, let response = response as? HTTPURLResponse, !(300..<400).contains(response.statusCode) else {
        promise.reject(error: RuntimeError("Auth request failed."))
        return
      }
      do {
        var fields = [String: String]()
        for (name, value) in response.allHeaderFields { fields[String(describing: name).lowercased()] = String(describing: value) }
        let envelope: [String: Any] = ["status": response.statusCode, "headers": fields, "body": String(data: data ?? Data(), encoding: .utf8) ?? ""]
        let encoded = try JSONSerialization.data(withJSONObject: envelope)
        promise.resolve(result: String(decoding: encoded, as: UTF8.self))
      } catch { promise.reject(error: RuntimeError("Auth request failed.")) }
    }.resume()
    return promise
  }

  func secureGet(key: String) throws -> any Promise<String?> {
    .parallel { try SecureItems.get(key) }
  }

  func secureSet(key: String, value: String) throws -> any Promise<Void> {
    .parallel { try SecureItems.set(key, value) }
  }

  func secureDelete(key: String) throws -> any Promise<Void> {
    .parallel {
      try SecureItems.delete(key)
      // biometric — begin
      ProtectedItems.delete(key)
      // biometric — end
    }
  }

  func secureDeleteCopy(key: String, protectedCopy: Bool) throws -> any Promise<Void> {
    .parallel {
      if !protectedCopy {
        try SecureItems.delete(key)
        return
      }
      // biometric — begin
      ProtectedItems.delete(key)
      // biometric — end
    }
  }

  // biometric — begin
  func biometricStatus() throws -> BiometricStatusInfo {
    Biometrics.status()
  }

  func authenticate(prompt: String, allowDeviceCredential: Bool) throws -> any Promise<BiometricOutcome> {
    .async { await Biometrics.authenticate(prompt: prompt, allowDeviceCredential: allowDeviceCredential) }
  }

  func secureSetProtected(key: String, value: String, allowDeviceCredential: Bool) throws -> any Promise<Void> {
    .parallel { try ProtectedItems.set(key, value, allowDeviceCredential: allowDeviceCredential) }
  }

  func secureGetProtected(key: String, prompt: String) throws -> any Promise<ProtectedRead> {
    // Off the main thread: the Keychain read waits while Face ID shows.
    .parallel { ProtectedItems.get(key, prompt: prompt) }
  }

  func setPrivacyShield(enabled: Bool) throws {
    PrivacyShield.shared.setEnabled(enabled)
  }

  func releasePrivacyShield() throws {
    PrivacyShield.shared.release()
  }

  func showLockCover(title: String, action: String, dark: Bool, onUnlock: any Callback<(), Void>) throws {
    LockCover.shared.show(title: title, action: action, dark: dark) { onUnlock.callAndForget() }
  }

  func hideLockCover() throws {
    LockCover.shared.hide()
  }
  // biometric — end

  func openAuthSession(url: String, callbackUrl: String, ephemeral: Bool) throws -> any Promise<String?> {
    guard let target = URL(string: url), let callback = URL(string: callbackUrl), let scheme = callback.scheme else {
      throw RuntimeError("openAuthSession: the URL or the callback URL is not valid.")
    }
    let promise = Promise_swift__Optional_swift__String_.pending()
    DispatchQueue.main.async {
      let completion: ASWebAuthenticationSession.CompletionHandler = { [weak self] result, error in
        self?.session = nil
        if let result { return promise.resolve(result: result.absoluteString) }
        if let error = error as? ASWebAuthenticationSessionError, error.code == .canceledLogin {
          return promise.resolve(result: nil)
        }
        promise.reject(error: error ?? RuntimeError("openAuthSession: the session ended without a callback."))
      }
      let session: ASWebAuthenticationSession
      if #available(iOS 17.4, *), scheme == "https", let host = callback.host {
        session = ASWebAuthenticationSession(url: target, callback: .https(host: host, path: callback.path), completionHandler: completion)
      } else {
        session = ASWebAuthenticationSession(url: target, callbackURLScheme: scheme, completionHandler: completion)
      }
      session.presentationContextProvider = self.presentation
      session.prefersEphemeralWebBrowserSession = ephemeral
      self.session?.cancel()
      self.session = session
      if !session.start() {
        self.session = nil
        promise.reject(error: RuntimeError("openAuthSession: the session could not start."))
      }
    }
    return promise
  }
}

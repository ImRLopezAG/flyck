internal import Foundation
internal import ObjectiveC

/// SDKs are linked by setup only for native.sentry apps. The pinned cocoa SDK's hybrid-envelope
/// selectors match its React Native bridge; no React Native runtime or JS HTTP client is involved.
enum TelemetrySentry {
  private static var started = false
  private static let lock = NSRecursiveLock()
  private static let consentKey = "flyck.telemetry.consent"
  private static let epochKey = "flyck.telemetry.epoch"
  private static var gate: TelemetryTransportGate.Type?
  private static var options: NSObject?
  private static var cacheRoot: URL {
    FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
      .appendingPathComponent("flyck-sentry", isDirectory: true)
  }

  static func setConsent(_ consent: Bool) throws {
    lock.lock()
    defer { lock.unlock() }
    let defaults = UserDefaults.standard
    // Persist before touching the SDK so a process restart observes the choice.
    defaults.set(consent, forKey: consentKey)
    if consent {
      if defaults.string(forKey: epochKey) == nil {
        defaults.set(UUID().uuidString, forKey: epochKey)
      }
      defaults.synchronize()
      start()
    } else {
      defaults.removeObject(forKey: epochKey)
      defaults.synchronize()
      // Close the transport's gate instead of invalidating its session: the SDK still owns that
      // session and its queue may replay cached reports on it after close, which must fail, not throw.
      gate?.close()
      gate = nil
      options?.setValue(false, forKey: "enabled")
      if started, let sdk = NSClassFromString("SentrySDKInternal") as? NSObject.Type {
        sdk.perform(NSSelectorFromString("close"))
      }
      started = false
      options = nil
      if FileManager.default.fileExists(atPath: cacheRoot.path) {
        try FileManager.default.removeItem(at: cacheRoot)
      }
    }
  }
  static func start() {
    lock.lock()
    defer { lock.unlock() }
    // No SDK initialization (including crash handlers) on a fresh install or after revocation.
    guard UserDefaults.standard.bool(forKey: consentKey),
      let epoch = UserDefaults.standard.string(forKey: epochKey) else {
      try? setConsent(false)
      return
    }
    guard !started,
      let config = Bundle.main.object(forInfoDictionaryKey: "FlyckSentry") as? [String: Any],
      let sdk = NSClassFromString("SentrySDKInternal") as? NSObject.Type,
      let optionsType = NSClassFromString("SentryOptions") as? NSObject.Type else { return }
    guard let options = optionsType.perform(NSSelectorFromString("new"))?.takeRetainedValue() as? NSObject else { return }
    options.setValue(config["dsn"], forKey: "dsn")
    if let release = config["release"] as? String, !release.isEmpty { options.setValue(release, forKey: "releaseName") }
    if let environment = config["environment"] as? String, !environment.isEmpty { options.setValue(environment, forKey: "environment") }
    // A new grant gets a separate cache so late writes from a closed SDK can never be replayed.
    options.setValue(cacheRoot.appendingPathComponent(epoch).path, forKey: "cacheDirectoryPath")
    options.setValue(0, forKey: "shutdownTimeInterval")
    let transportGate = TelemetryTransportGate.make()
    let configuration = URLSessionConfiguration.ephemeral
    configuration.protocolClasses = [transportGate] + (configuration.protocolClasses ?? [])
    options.setValue(URLSession(configuration: configuration), forKey: "urlSession")
    gate = transportGate
    Self.options = options
    options.setValue(true, forKey: "enableAutoSessionTracking")
    sdk.perform(NSSelectorFromString("startWithOptions:"), with: options)
    started = true
  }

  static func capture(_ envelope: String) throws {
    lock.lock()
    defer { lock.unlock() }
    guard UserDefaults.standard.bool(forKey: consentKey) else { return }
    guard started,
      let serializer = NSClassFromString("SentrySerialization") as? NSObject.Type,
      let sdk = NSClassFromString("SentrySDKInternal") as? NSObject.Type,
      let data = envelope.data(using: .utf8),
      let parsed = serializer.perform(NSSelectorFromString("envelopeWithData:"), with: data)?.takeUnretainedValue()
    else { throw NSError(domain: "Flyck.Sentry", code: 1, userInfo: [NSLocalizedDescriptionKey: "Native Sentry transport unavailable; run setup."]) }
    sdk.perform(NSSelectorFromString("captureEnvelope:"), with: parsed)
  }

  static func breadcrumb(_ json: String) throws {
    lock.lock()
    defer { lock.unlock() }
    guard UserDefaults.standard.bool(forKey: consentKey) else { return }
    guard started, let data = json.data(using: .utf8),
      let value = try JSONSerialization.jsonObject(with: data) as? [String: Any],
      let type = NSClassFromString("SentryBreadcrumb") as? NSObject.Type,
      let sdk = NSClassFromString("SentrySDKInternal") as? NSObject.Type else {
      throw NSError(domain: "Flyck.Sentry", code: 1, userInfo: [NSLocalizedDescriptionKey: "Native Sentry transport unavailable; run setup."])
    }
    guard let crumb = type.perform(NSSelectorFromString("new"))?.takeRetainedValue() as? NSObject else { return }
    for key in ["category", "message", "data"] { if let value = value[key] { crumb.setValue(value, forKey: key) } }
    if let timestamp = value["timestamp"] as? Double { crumb.setValue(Date(timeIntervalSince1970: timestamp), forKey: "timestamp") }
    sdk.perform(NSSelectorFromString("addBreadcrumb:"), with: crumb)
  }
}

/// Refuses every request of one transport once consent for it is revoked. Each transport gets its
/// own subclass, so granting again never reopens a closed SDK's session.
final class TelemetryTransportGate: URLProtocol {
  private static let lock = NSLock()
  private static var closed = Set<ObjectIdentifier>()
  private static var count = 0

  static func make() -> TelemetryTransportGate.Type {
    lock.lock()
    defer { lock.unlock() }
    count += 1
    let name = "FlyckTelemetryTransportGate\(count)_\(UUID().uuidString.replacingOccurrences(of: "-", with: ""))"
    guard let made = objc_allocateClassPair(TelemetryTransportGate.self, name, 0) else { return TelemetryTransportGate.self }
    objc_registerClassPair(made)
    return made as! TelemetryTransportGate.Type
  }
  static func close() {
    lock.lock()
    closed.insert(ObjectIdentifier(self))
    lock.unlock()
  }
  private static var isClosed: Bool {
    lock.lock()
    defer { lock.unlock() }
    return closed.contains(ObjectIdentifier(self))
  }

  // An open gate declines, so the session's default loading sends the request unchanged.
  override class func canInit(with request: URLRequest) -> Bool { isClosed }
  override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
  override func startLoading() {
    client?.urlProtocol(self, didFailWithError: NSError(domain: "Flyck.Sentry", code: 2, userInfo: [NSLocalizedDescriptionKey: "Telemetry consent was revoked."]))
  }
  override func stopLoading() {}
}

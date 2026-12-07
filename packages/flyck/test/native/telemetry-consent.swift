internal import Foundation

// Runtime stand-ins exercise the real reflection adapter without linking a vendor SDK.
@objc(SentryOptions) final class TestOptions: NSObject {
  @objc dynamic var dsn: String?
  @objc dynamic var releaseName: String?
  @objc dynamic var environment: String?
  @objc dynamic var cacheDirectoryPath = ""
  @objc dynamic var enableAutoSessionTracking = false
  @objc dynamic var shutdownTimeInterval: Double = 2
  @objc dynamic var urlSession: URLSession?
  @objc dynamic var enabled = true
}
@objc(SentrySDKInternal) final class TestSDK: NSObject {
  static var starts = 0
  static var closes = 0
  static var options: TestOptions?
  @objc(startWithOptions:) static func start(_ value: TestOptions) {
    starts += 1
    options = value
  }
  @objc static func close() {
    precondition(options?.enabled == false)
    precondition(options?.shutdownTimeInterval == 0)
    closes += 1
  }
}

/// Mirrors the vendor transport replaying cached reports on its own queue while consent is revoked:
/// it builds a task on the session it was given, which throws if that session was invalidated.
enum CachedReportReplay {
  static func send(on session: URLSession) -> Error? {
    let done = DispatchSemaphore(value: 0)
    var failure: Error?
    DispatchQueue(label: "test.sentry.http-transport").async {
      let task = session.dataTask(with: URL(string: "https://example.invalid/api/1/envelope/")!) { _, _, error in
        failure = error
        done.signal()
      }
      task.resume()
    }
    precondition(done.wait(timeout: .now() + 10) == .success, "replay must finish")
    return failure
  }
  static func expectBlocked(_ session: URLSession, _ message: String) {
    let error = send(on: session) as NSError?
    precondition(error?.domain == "Flyck.Sentry" && error?.code == 2, "\(message): \(String(describing: error))")
  }
}

/// Stands in for the JavaScript bundle loading: Nitro UI loads it after the subscribers' launch hooks.
final class BundleLoadProbe: FlyckAppDelegateSubscriber {
  static var startsSeen: [Int] = []
  init() {}
  func applicationDidFinishLaunching(_ launchOptions: [AnyHashable: Any]?) { Self.startsSeen.append(TestSDK.starts) }
}

/// What `flyck setup` generates in the app; listed in the order it writes, early ones first.
@objc(FlyckSubscribers) final class FlyckSubscribers: NSObject, FlyckSubscriberList {
  static let appDelegateSubscribers: [any FlyckAppDelegateSubscriber] = [TelemetryAppDelegateSubscriber(), BundleLoadProbe()]
}

@main enum ConsentChecks {
  static func main() throws {
    let defaults = UserDefaults.standard
    defaults.removeObject(forKey: "flyck.telemetry.consent")
    defaults.removeObject(forKey: "flyck.telemetry.epoch")
    FlyckSubscriberRegistry.launch(nil)
    precondition(TestSDK.starts == 0, "fresh install must not start collection")
    try TelemetrySentry.capture("ignored without consent")
    try TelemetrySentry.breadcrumb("ignored without consent")
    try TelemetrySentry.setConsent(true)
    precondition(TestSDK.starts == 1)
    precondition(defaults.bool(forKey: "flyck.telemetry.consent"))
    let first = TestSDK.options!.cacheDirectoryPath
    let firstURL = URL(fileURLWithPath: first)
    try FileManager.default.createDirectory(at: firstURL, withIntermediateDirectories: true)
    try Data("queued crash".utf8).write(to: firstURL.appendingPathComponent("report"))
    FlyckSubscriberRegistry.launch(nil)
    precondition(TestSDK.starts == 1, "repeated startup must be idempotent")
    try TelemetrySentry.setConsent(false)
    precondition(TestSDK.closes == 1)
    precondition(!FileManager.default.fileExists(atPath: first))
    precondition(!defaults.bool(forKey: "flyck.telemetry.consent"))
    // Pending reports replayed after revocation neither crash nor reach the network.
    let revokedSession = TestSDK.options!.urlSession!
    CachedReportReplay.expectBlocked(revokedSession, "revoked transport must refuse cached reports")
    FlyckSubscriberRegistry.launch(nil)
    precondition(TestSDK.starts == 1, "revoked startup must remain off")
    // An old SDK could still finish a disk write; a later grant must not read that cache.
    try FileManager.default.createDirectory(at: firstURL, withIntermediateDirectories: true)
    try Data("late report".utf8).write(to: firstURL.appendingPathComponent("report"))
    try TelemetrySentry.setConsent(true)
    precondition(TestSDK.starts == 2)
    precondition(TestSDK.options!.cacheDirectoryPath != first)
    precondition(TestSDK.options!.urlSession !== revokedSession)
    CachedReportReplay.expectBlocked(revokedSession, "a new grant must not reopen the old transport")
    try TelemetrySentry.setConsent(false)
    precondition(!FileManager.default.fileExists(atPath: first))
    // A granted install starts the native SDK in launch, before the bundle loads.
    let startsBefore = TestSDK.starts
    defaults.set(true, forKey: "flyck.telemetry.consent")
    defaults.set("launch-epoch", forKey: "flyck.telemetry.epoch")
    FlyckSubscriberRegistry.launch(nil)
    precondition(TestSDK.starts == startsBefore + 1, "launch must start the granted SDK")
    precondition(BundleLoadProbe.startsSeen.last == startsBefore + 1, "the SDK must start before the bundle loads")
    try TelemetrySentry.setConsent(false)
    print("PASS: native consent defaults, persistence, idempotence, revoke, purge, regrant isolation and cached-report replay after revoke")
  }
}

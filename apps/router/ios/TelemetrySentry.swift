internal import Foundation
internal import ObjectiveC

/// SDKs are linked by setup only for native.sentry apps. The pinned cocoa SDK's hybrid-envelope
/// selectors match its React Native bridge; no React Native runtime or JS HTTP client is involved.
enum TelemetrySentry {
  private static var started = false
  static func start() {
    guard !started,
      let config = Bundle.main.object(forInfoDictionaryKey: "NitroRouterSentry") as? [String: Any],
      let sdk = NSClassFromString("SentrySDKInternal") as? NSObject.Type,
      let optionsType = NSClassFromString("SentryOptions") as? NSObject.Type else { return }
    guard let options = optionsType.perform(NSSelectorFromString("new"))?.takeRetainedValue() as? NSObject else { return }
    options.setValue(config["dsn"], forKey: "dsn")
    if let release = config["release"] as? String, !release.isEmpty { options.setValue(release, forKey: "releaseName") }
    if let environment = config["environment"] as? String, !environment.isEmpty { options.setValue(environment, forKey: "environment") }
    options.setValue(true, forKey: "enableAutoSessionTracking")
    sdk.perform(NSSelectorFromString("startWithOptions:"), with: options)
    started = true
  }

  static func capture(_ envelope: String) throws {
    guard started,
      let serializer = NSClassFromString("SentrySerialization") as? NSObject.Type,
      let sdk = NSClassFromString("SentrySDKInternal") as? NSObject.Type,
      let data = envelope.data(using: .utf8),
      let parsed = serializer.perform(NSSelectorFromString("envelopeWithData:"), with: data)?.takeUnretainedValue()
    else { throw NSError(domain: "NitroRouter.Sentry", code: 1, userInfo: [NSLocalizedDescriptionKey: "Native Sentry transport unavailable; run setup."]) }
    sdk.perform(NSSelectorFromString("captureEnvelope:"), with: parsed)
  }

  static func breadcrumb(_ json: String) throws {
    guard started, let data = json.data(using: .utf8),
      let value = try JSONSerialization.jsonObject(with: data) as? [String: Any],
      let type = NSClassFromString("SentryBreadcrumb") as? NSObject.Type,
      let sdk = NSClassFromString("SentrySDKInternal") as? NSObject.Type else {
      throw NSError(domain: "NitroRouter.Sentry", code: 1, userInfo: [NSLocalizedDescriptionKey: "Native Sentry transport unavailable; run setup."])
    }
    guard let crumb = type.perform(NSSelectorFromString("new"))?.takeRetainedValue() as? NSObject else { return }
    for key in ["category", "message", "data"] { if let value = value[key] { crumb.setValue(value, forKey: key) } }
    if let timestamp = value["timestamp"] as? Double { crumb.setValue(Date(timeIntervalSince1970: timestamp), forKey: "timestamp") }
    sdk.perform(NSSelectorFromString("addBreadcrumb:"), with: crumb)
  }
}

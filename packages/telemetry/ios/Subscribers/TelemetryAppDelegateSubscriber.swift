internal import Foundation
#if canImport(Flyck)
public import Flyck
#endif

// telemetry-adapters — begin
/// Starts native crash reporting at launch, with `early` priority, so it runs before the
/// JavaScript bundle loads and before the other subscribers. It starts only with consent.
public final class TelemetryAppDelegateSubscriber: FlyckAppDelegateSubscriber {
  public init() {}

  public func applicationDidFinishLaunching(_ launchOptions: [AnyHashable: Any]?) {
    TelemetrySentry.start()
  }
}
// telemetry-adapters — end

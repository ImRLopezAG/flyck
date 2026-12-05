internal import Foundation
internal import Darwin
internal import UIKit
internal import Network
internal import NitroModules

/// Native launch timing and reachability. Loaded only by an enabled telemetry runtime.
final class HybridRouterTelemetry: HybridRouterTelemetrySpec {
  private let monitor = NWPathMonitor()
  private var draw: TelemetryDisplayMark?
  private static var drawn = false

  func setConsent(consent: Bool) throws { try TelemetrySentry.setConsent(consent) }

  func captureEnvelope(envelope: String) throws { try TelemetrySentry.capture(envelope) }
  func addBreadcrumb(breadcrumb: String) throws { try TelemetrySentry.breadcrumb(breadcrumb) }

  func firstDraw(callback: any Callback<(Double, Double), Void>) throws {
    guard !Self.drawn else { return }
    Self.drawn = true
    var info = kinfo_proc()
    var size = MemoryLayout<kinfo_proc>.stride
    var mib: [Int32] = [CTL_KERN, KERN_PROC, KERN_PROC_PID, getpid()]
    guard sysctl(&mib, UInt32(mib.count), &info, &size, nil, 0) == 0 else { return }
    let start = info.kp_proc.p_starttime
    let processStart = Double(start.tv_sec) * 1000 + Double(start.tv_usec) / 1000
    DispatchQueue.main.async {
      self.draw = TelemetryDisplayMark { [weak self] in
        callback.callAndForget(Date().timeIntervalSince1970 * 1000, processStart)
        self?.draw = nil
      }
    }
  }

  func observeConnectivity(callback: any Callback<(Bool), Void>) throws {
    monitor.pathUpdateHandler = { path in callback.callAndForget(path.status == .satisfied) }
    monitor.start(queue: DispatchQueue(label: "nitro-router.telemetry.network"))
  }

  deinit { monitor.cancel() }
}

/// Two display ticks let the screen committed before this request reach the display.
private final class TelemetryDisplayMark: NSObject {
  private var link: CADisplayLink?
  private var ticks = 0
  private let complete: () -> Void
  init(complete: @escaping () -> Void) {
    self.complete = complete
    super.init()
    link = CADisplayLink(target: self, selector: #selector(tick))
    link?.add(to: .main, forMode: .common)
  }
  @objc private func tick() {
    ticks += 1
    if ticks < 2 { return }
    link?.invalidate()
    link = nil
    complete()
  }
}

internal import Foundation
internal import Darwin
internal import UIKit
internal import Network
internal import NitroModules

/// Native launch timing and reachability. Loaded only by an enabled telemetry runtime.
final class HybridRouterTelemetry: HybridRouterTelemetrySpec {
  private let monitor = NWPathMonitor()
  private var draw: TelemetryDisplayMark?
  // perf — begin
  private var displayCallbacks: TelemetryDisplayCallbacks?
  private var gpu: TelemetryProcessGpu?
  // perf — end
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
    monitor.start(queue: DispatchQueue(label: "flyck.telemetry.network"))
  }

  // perf — begin
  func observeDisplayCallbacks(windowMs: Double, callback: any Callback<(DisplayCallbackWindow), Void>) throws {
    let window = min(10_000, max(250, windowMs.isFinite ? windowMs : 1000)) / 1000
    DispatchQueue.main.async {
      self.displayCallbacks?.stop()
      self.displayCallbacks = TelemetryDisplayCallbacks(window: window) { callback.callAndForget($0) }
    }
  }

  func stopDisplayCallbacks() throws {
    DispatchQueue.main.async {
      self.displayCallbacks?.stop()
      self.displayCallbacks = nil
    }
  }

  func processMemory() throws -> ProcessMemory? {
    // phys_footprint is the figure Xcode's memory gauge and jetsam use.
    var info = task_vm_info_data_t()
    var count = mach_msg_type_number_t(MemoryLayout<task_vm_info_data_t>.size / MemoryLayout<natural_t>.size)
    let result = withUnsafeMutablePointer(to: &info) {
      $0.withMemoryRebound(to: integer_t.self, capacity: Int(count)) {
        task_info(mach_task_self_, task_flavor_t(TASK_VM_INFO), $0, &count)
      }
    }
    guard result == KERN_SUCCESS else { return nil }
    return ProcessMemory(bytes: Double(info.phys_footprint), measure: .physfootprint)
  }

  func gpuSupport() throws -> GpuSupport {
    // iOS has no public per-frame GPU timing for UIKit content; the process's GPU time is what it reports.
    GpuSupport(status: TelemetryProcessGpu.read() == nil ? .platformunsupported : .supported, measure: .processgputime)
  }

  func observeGpu(windowMs: Double, callback: any Callback<(GpuWindow), Void>) throws {
    guard TelemetryProcessGpu.read() != nil else { return }
    let window = min(10_000, max(250, windowMs.isFinite ? windowMs : 1000)) / 1000
    DispatchQueue.main.async {
      self.gpu?.stop()
      self.gpu = TelemetryProcessGpu(window: window) { callback.callAndForget($0) }
    }
  }

  func stopGpu() throws {
    DispatchQueue.main.async {
      self.gpu?.stop()
      self.gpu = nil
    }
  }
  // perf — end

  deinit {
    monitor.cancel()
    // perf — begin
    // The display link retains its target, not this object; stop it on the main thread it runs on.
    if let callbacks = displayCallbacks { DispatchQueue.main.async { callbacks.stop() } }
    gpu?.stop()
    // perf — end
  }
}

// perf — begin
/// Aggregates intervals between consecutive CADisplayLink vsync timestamps into bounded windows.
/// Main thread only.
private final class TelemetryDisplayCallbacks: NSObject {
  private var link: CADisplayLink?
  private let window: CFTimeInterval
  private let report: (DisplayCallbackWindow) -> Void
  private var start: CFTimeInterval?
  private var last: CFTimeInterval?
  private var count = 0
  private var total: CFTimeInterval = 0
  private var longest: CFTimeInterval = 0
  private var expected: CFTimeInterval = 0
  private var late = 0

  init(window: CFTimeInterval, report: @escaping (DisplayCallbackWindow) -> Void) {
    self.window = window
    self.report = report
    super.init()
    // A weak proxy: CADisplayLink retains its target until invalidated.
    let link = CADisplayLink(target: TelemetryWeakTarget(self), selector: #selector(TelemetryWeakTarget.tick(_:)))
    link.add(to: .main, forMode: .common)
    self.link = link
  }

  func stop() {
    link?.invalidate()
    link = nil
  }

  fileprivate func tick(_ link: CADisplayLink) {
    let now = link.timestamp
    let nominal = link.targetTimestamp - link.timestamp
    if nominal > 0 { expected = nominal }
    if let previous = last {
      let interval = now - previous
      count += 1
      total += interval
      longest = max(longest, interval)
      if expected > 0 && interval > expected * 1.5 { late += 1 }
    } else {
      start = now
    }
    last = now
    guard let first = start, count > 0, now - first >= window else { return }
    report(DisplayCallbackWindow(
      windowMs: (now - first) * 1000,
      intervals: Double(count),
      expectedIntervalMs: expected * 1000,
      meanIntervalMs: total / Double(count) * 1000,
      maxIntervalMs: longest * 1000,
      lateIntervals: Double(late)))
    start = now
    count = 0
    total = 0
    longest = 0
    late = 0
  }

  deinit { link?.invalidate() }
}

/// Reports the GPU time the kernel charged to this process in each window, from `TASK_POWER_INFO_V2`.
/// That is the app's own GPU work (Metal, Core Image, in-process rendering); Core Animation's
/// compositing runs in the system render server and is not included. Timer on a private queue.
private final class TelemetryProcessGpu {
  private let timer: DispatchSourceTimer
  private var last: (uptime: UInt64, gpu: UInt64)?

  /// Nanoseconds of GPU time charged to this process so far, or nil when the platform will not say.
  static func read() -> UInt64? {
    #if targetEnvironment(simulator)
    // The simulator renders on the host GPU and reports none of it to the simulated process.
    return nil
    #else
    var info = task_power_info_v2_data_t()
    var count = mach_msg_type_number_t(MemoryLayout<task_power_info_v2_data_t>.size / MemoryLayout<natural_t>.size)
    let result = withUnsafeMutablePointer(to: &info) {
      $0.withMemoryRebound(to: integer_t.self, capacity: Int(count)) {
        task_info(mach_task_self_, task_flavor_t(TASK_POWER_INFO_V2), $0, &count)
      }
    }
    guard result == KERN_SUCCESS else { return nil }
    return info.gpu_energy.task_gpu_utilisation
    #endif
  }

  init(window: TimeInterval, report: @escaping (GpuWindow) -> Void) {
    timer = DispatchSource.makeTimerSource(queue: DispatchQueue(label: "flyck.telemetry.gpu", qos: .utility))
    timer.schedule(deadline: .now() + window, repeating: window, leeway: .milliseconds(50))
    last = Self.read().map { (DispatchTime.now().uptimeNanoseconds, $0) }
    timer.setEventHandler { [weak self] in
      guard let self, let gpu = Self.read() else { return }
      let now = DispatchTime.now().uptimeNanoseconds
      defer { self.last = (now, gpu) }
      guard let previous = self.last else { return }
      // The counter only grows; a smaller value means it was reset, so this window has no figure.
      guard gpu >= previous.gpu, now > previous.uptime else { return }
      report(GpuWindow(
        measure: .processgputime,
        windowMs: Double(now - previous.uptime) / 1e6,
        frames: 0,
        gpuMs: Double(gpu - previous.gpu) / 1e6,
        maxFrameGpuMs: 0))
    }
    timer.resume()
  }

  /// Idempotent; the event handler is released with the cancelled source.
  func stop() { timer.cancel() }

  deinit { timer.cancel() }
}

private final class TelemetryWeakTarget: NSObject {
  private weak var owner: TelemetryDisplayCallbacks?
  init(_ owner: TelemetryDisplayCallbacks) { self.owner = owner }
  @objc func tick(_ link: CADisplayLink) {
    guard let owner else { return link.invalidate() }
    owner.tick(link)
  }
}
// perf — end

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

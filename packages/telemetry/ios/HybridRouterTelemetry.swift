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
  private var watchdog: TelemetryMainThreadWatchdog?
  private let watchdogLock = NSLock()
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

  func observeMainThread(windowMs: Double, callback: any Callback<(MainThreadWindow), Void>) throws {
    let window = min(10_000, max(250, windowMs.isFinite ? windowMs : 1000)) / 1000
    // Not on the main thread: the watchdog must start even while the main thread is busy.
    let next = TelemetryMainThreadWatchdog(window: window) { callback.callAndForget($0) }
    watchdogLock.lock()
    let previous = watchdog
    watchdog = next
    watchdogLock.unlock()
    previous?.stop()
  }

  func stopMainThread() throws {
    watchdogLock.lock()
    let current = watchdog
    watchdog = nil
    watchdogLock.unlock()
    current?.stop()
  }
  // perf — end

  deinit {
    monitor.cancel()
    // perf — begin
    // The display link retains its target, not this object; stop it on the main thread it runs on.
    if let callbacks = displayCallbacks { DispatchQueue.main.async { callbacks.stop() } }
    gpu?.stop()
    watchdog?.stop()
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

/// Development watchdog. A timer on its own utility queue posts one probe at a time to the main
/// queue and records how long it waited; it also records when its own timer fires late. Times are
/// measured on this queue, so they do not depend on when JS receives the window. A probe's wait is
/// a lower bound on how long the main thread was busy, to within one probe interval. Queue only.
private final class TelemetryMainThreadWatchdog {
  static let probeInterval: UInt64 = 50_000_000
  static let threshold: UInt64 = 50_000_000
  static let maxEpisodes = 8

  private let queue = DispatchQueue(label: "flyck.telemetry.watchdog", qos: .utility)
  private let timer: DispatchSourceTimer
  private let window: UInt64
  private let report: (MainThreadWindow) -> Void
  private var stopped = false
  /// Window start on both clocks; wall milliseconds are derived from uptime within a window.
  private var windowUptime: UInt64 = 0
  private var windowWall: Double = 0
  private var lastFire: UInt64 = 0
  /// The probe on the main queue now. `continued` probes already reported part of their wait.
  private var outstanding: (sent: UInt64, continued: Bool)?
  private var probes = 0
  private var stalls = 0
  private var totalStall: UInt64 = 0
  private var maxStall: UInt64 = 0
  private var delays = 0
  private var maxDelay: UInt64 = 0
  private var stallEpisodes: [(start: UInt64, end: UInt64)] = []
  private var delayEpisodes: [(start: UInt64, end: UInt64)] = []

  init(window: TimeInterval, report: @escaping (MainThreadWindow) -> Void) {
    self.window = UInt64(window * 1e9)
    self.report = report
    timer = DispatchSource.makeTimerSource(queue: queue)
    timer.schedule(deadline: .now() + .nanoseconds(Int(Self.probeInterval)),
                   repeating: .nanoseconds(Int(Self.probeInterval)), leeway: .milliseconds(5))
    queue.async { [weak self] in
      guard let self else { return }
      let now = DispatchTime.now().uptimeNanoseconds
      self.begin(now)
      self.lastFire = now
    }
    timer.setEventHandler { [weak self] in self?.fire() }
    timer.resume()
  }

  /// Idempotent; a probe still on the main queue is ignored when it runs.
  func stop() {
    timer.cancel()
    queue.async { [weak self] in self?.stopped = true }
  }

  deinit { timer.cancel() }

  private func wall(_ uptime: UInt64) -> Double {
    windowWall + (Double(uptime) - Double(windowUptime)) / 1e6
  }

  private func begin(_ now: UInt64) {
    windowUptime = now
    windowWall = Date().timeIntervalSince1970 * 1000
    probes = 0
    stalls = 0
    totalStall = 0
    maxStall = 0
    delays = 0
    maxDelay = 0
    stallEpisodes = []
    delayEpisodes = []
  }

  private static func keep(_ episodes: inout [(start: UInt64, end: UInt64)], _ episode: (start: UInt64, end: UInt64)) {
    episodes.append(episode)
    guard episodes.count > maxEpisodes else { return }
    // Bounded: drop the shortest.
    if let shortest = episodes.indices.min(by: { episodes[$0].end - episodes[$0].start < episodes[$1].end - episodes[$1].start }) {
      episodes.remove(at: shortest)
    }
  }

  private func stall(from start: UInt64, to end: UInt64, always: Bool) {
    let wait = end > start ? end - start : 0
    guard always || wait >= Self.threshold else { return }
    stalls += 1
    totalStall += wait
    maxStall = max(maxStall, wait)
    Self.keep(&stallEpisodes, (start, end))
  }

  private func fire() {
    guard !stopped else { return }
    let now = DispatchTime.now().uptimeNanoseconds
    // This thread was not scheduled on time either: the process or device was busy or suspended.
    let due = lastFire + Self.probeInterval
    if lastFire > 0, now > due, now - due >= Self.threshold {
      delays += 1
      maxDelay = max(maxDelay, now - due)
      Self.keep(&delayEpisodes, (due, now))
    }
    lastFire = now
    if outstanding == nil {
      outstanding = (now, false)
      DispatchQueue.main.async { [weak self] in
        let answered = DispatchTime.now().uptimeNanoseconds
        self?.queue.async { self?.answer(sent: now, at: answered) }
      }
    }
    guard now - windowUptime >= window else { return }
    // A probe still waiting past the threshold is reported up to now, so this window never looks
    // quiet while the main thread is blocked; the rest of its wait goes to the next window.
    if let pending = outstanding, now > pending.sent, pending.continued || now - pending.sent >= Self.threshold {
      stall(from: pending.sent, to: now, always: true)
      outstanding = (now, true)
    }
    let episodes =
      stallEpisodes.map { MainThreadEpisode(kind: .mainthread, startMs: wall($0.start), endMs: wall($0.end)) } +
      delayEpisodes.map { MainThreadEpisode(kind: .scheduler, startMs: wall($0.start), endMs: wall($0.end)) }
    report(MainThreadWindow(
      startMs: windowWall,
      endMs: wall(now),
      probes: Double(probes),
      probeIntervalMs: Double(Self.probeInterval) / 1e6,
      thresholdMs: Double(Self.threshold) / 1e6,
      stalls: Double(stalls),
      maxStallMs: Double(maxStall) / 1e6,
      totalStallMs: Double(totalStall) / 1e6,
      schedulerDelays: Double(delays),
      maxSchedulerDelayMs: Double(maxDelay) / 1e6,
      episodes: episodes))
    begin(now)
  }

  private func answer(sent: UInt64, at answered: UInt64) {
    guard !stopped, let pending = outstanding else { return }
    // A continued probe was re-based to the window start; its original send time is `sent`.
    guard pending.continued || pending.sent == sent else { return }
    outstanding = nil
    probes += 1
    stall(from: pending.sent, to: max(answered, pending.sent), always: pending.continued)
  }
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

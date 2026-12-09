import os
import QuartzCore
import UIKit

@main
class AppDelegate: UIResponder, UIApplicationDelegate {
  private let frames = FrameLogger()

  func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    frames.start()
    return true
  }
}

/// Main-thread frame timing for the list benchmark (docs/research/list-benchmark.md). React
/// Native's requestAnimationFrame runs on the JavaScript thread, so it cannot see UI-thread hitches.
/// Each second this logs one line with that second's frames; scripts/run-list-bench.ts reads the
/// simulator log and sums the seconds inside a scenario.
final class FrameLogger: NSObject {
  private var link: CADisplayLink?
  private var last: CFTimeInterval = 0
  private var windowStart: CFTimeInterval = 0
  private var frames = 0
  private var janky = 0
  private var dropped = 0
  private var longest: CFTimeInterval = 0
  private let log = Logger(subsystem: "dev.flyck.listbenchrn", category: "bench")

  func start() {
    let link = CADisplayLink(target: self, selector: #selector(tick(_:)))
    link.add(to: .main, forMode: .common)
    self.link = link
  }

  @objc private func tick(_ link: CADisplayLink) {
    let now = link.timestamp
    let budget = link.targetTimestamp - link.timestamp
    if last > 0 {
      let interval = now - last
      frames += 1
      if interval > budget * 1.5 { janky += 1 }
      dropped += max(0, Int((interval / budget).rounded()) - 1)
      longest = max(longest, interval)
    } else {
      windowStart = now
    }
    last = now
    if now - windowStart >= 1 {
      let epoch = Date().timeIntervalSince1970 * 1000
      log.notice(
        "BENCH_FRAMES epochMs=\(epoch, format: .fixed(precision: 0), privacy: .public) frames=\(self.frames, privacy: .public) janky=\(self.janky, privacy: .public) dropped=\(self.dropped, privacy: .public) budgetMs=\(budget * 1000, format: .fixed(precision: 2), privacy: .public) longestMs=\(self.longest * 1000, format: .fixed(precision: 1), privacy: .public)"
      )
      windowStart = now
      frames = 0
      janky = 0
      dropped = 0
      longest = 0
    }
  }
}

import NitroUIApp
import os
import NitroUIDev
import NitroUIRuntime
import UIKit
import Flyck

@main
final class AppDelegate: FlyckAppDelegate {
  private let probe = BenchNativeProbe(subsystem: "dev.flyck.listbench.flyck")

  override func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?
  ) -> Bool {
    nitroUIRegisterAppModules()
    registerDevLoader()
    probe.start()
    return super.application(application, didFinishLaunchingWithOptions: launchOptions)
  }
}

/// The list benchmark's native probe (docs/research/list-benchmark.md), the same file in all three
/// benchmark apps. On every display frame it records the main thread's frame interval and the
/// list's visible blank area: the part of the list's viewport that no rendered row covers.
///
/// A row is a view as wide as the list whose height is one of the benchmark's exact row heights,
/// and it counts as rendered once it holds at least one drawn leaf view (its bubble, text or photo).
/// That reads what is on screen in UIKit, the same way for every list, rather than when each
/// list's JavaScript committed a row. Each second it logs one BENCH_NATIVE line; the driver sums
/// the seconds inside a scenario.
///
/// Once per launch it also logs BENCH_FIRST_ROWS: the end of the first Core Animation commit after
/// which rendered rows cover the whole viewport with the list at its end (every scenario opens at
/// the newest message). That is when the reader can see the conversation, measured the same way
/// for the three lists. A list's own "first row" moment differs between them: in React Native a
/// row's layout effect runs at its JavaScript commit, before the UI thread mounts it, and in flyck
/// when the native list binds the row, which can be before its screen is in the window. A
/// UIUpdateLink runs the check right after each commit UIKit makes, without asking for more; a
/// display-link tick saw the rows late whenever the main thread stayed busy after that commit.
final class BenchNativeProbe: NSObject {
  private static let rowHeights: [CGFloat] = [58, 80, 102, 124, 146, 175, 248, 303]
  private var link: CADisplayLink?
  private var last: CFTimeInterval = 0
  private var windowStart: CFTimeInterval = 0
  private var frames = 0
  private var janky = 0
  private var dropped = 0
  private var longest: CFTimeInterval = 0
  private var blankFrames = 0
  private var blankArea: CGFloat = 0
  private var maxBlank: CGFloat = 0
  private let log: Logger
  private var firstRowsSeen = false
  private var updateLink: AnyObject?

  init(subsystem: String) {
    log = Logger(subsystem: subsystem, category: "bench")
  }

  func start() {
    let link = CADisplayLink(target: self, selector: #selector(tick(_:)))
    link.add(to: .main, forMode: .common)
    self.link = link
    NotificationCenter.default.addObserver(forName: UIScene.willConnectNotification, object: nil, queue: nil) {
      [weak self] note in self?.watchCommits(in: note.object as? UIScene)
    }
  }

  @objc private func tick(_ link: CADisplayLink) {
    watchCommits()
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
    let blank = measureBlank()
    if blank > 0.5 {
      blankFrames += 1
      blankArea += blank
      maxBlank = max(maxBlank, blank)
    }
    if now - windowStart >= 1 {
      let epoch = Date().timeIntervalSince1970 * 1000
      log.notice(
        "BENCH_NATIVE epochMs=\(epoch, format: .fixed(precision: 0), privacy: .public) frames=\(self.frames, privacy: .public) janky=\(self.janky, privacy: .public) dropped=\(self.dropped, privacy: .public) longestMs=\(self.longest * 1000, format: .fixed(precision: 1), privacy: .public) seconds=\(now - self.windowStart, format: .fixed(precision: 3), privacy: .public) blankFrames=\(self.blankFrames, privacy: .public) blankArea=\(self.blankArea, format: .fixed(precision: 0), privacy: .public) maxBlank=\(self.maxBlank, format: .fixed(precision: 0), privacy: .public)"
      )
      windowStart = now
      frames = 0
      janky = 0
      dropped = 0
      longest = 0
      blankFrames = 0
      blankArea = 0
      maxBlank = 0
    }
  }

  private var window: UIWindow? {
    UIApplication.shared.connectedScenes
      .compactMap { ($0 as? UIWindowScene)?.keyWindow }
      .first
  }

  /// The largest scroll view on screen: the list.
  private func listView(in root: UIView) -> UIScrollView? {
    var best: UIScrollView?
    var bestArea: CGFloat = 0
    var stack = [root]
    while let view = stack.popLast() {
      if view.isHidden || view.alpha < 0.01 { continue }
      if let scroll = view as? UIScrollView, scroll.bounds.width * scroll.bounds.height > bestArea {
        best = scroll
        bestArea = scroll.bounds.width * scroll.bounds.height
      }
      stack.append(contentsOf: view.subviews)
    }
    return best
  }

  /// Watches UIKit's commits from the moment the app's window scene connects.
  private func watchCommits(in connecting: UIScene? = nil) {
    guard updateLink == nil, #available(iOS 18.0, *),
          let scene = (connecting ?? UIApplication.shared.connectedScenes.first) as? UIWindowScene else { return }
    let link = UIUpdateLink(windowScene: scene)
    link.addAction(to: .afterCATransactionCommit) { [weak self] link, _ in
      guard let self, self.checkFirstRows() else { return }
      link.isEnabled = false
    }
    link.isEnabled = true
    updateLink = link
  }

  /// Logs BENCH_FIRST_ROWS the first time the committed views show a full viewport of rows at the end.
  private func checkFirstRows() -> Bool {
    guard !firstRowsSeen, let window, let list = listView(in: window), Self.showsEnd(list),
          measureBlank() < 0.5 else { return firstRowsSeen }
    firstRowsSeen = true
    let epoch = Date().timeIntervalSince1970 * 1000
    log.notice("BENCH_FIRST_ROWS epochMs=\(epoch, format: .fixed(precision: 1), privacy: .public)")
    return true
  }

  /// The list has content taller than its viewport and is scrolled to the end of it.
  private static func showsEnd(_ list: UIScrollView) -> Bool {
    let height = list.bounds.height
    let end = list.contentSize.height + list.adjustedContentInset.bottom
    return height > 0 && list.contentSize.height > height && list.contentOffset.y + height >= end - 1
  }

  private static func isRowHeight(_ height: CGFloat) -> Bool {
    rowHeights.contains { abs($0 - height) < 0.6 }
  }

  /// Whether a view draws something below it: a visible leaf with a size.
  private static func hasDrawnLeaf(_ view: UIView) -> Bool {
    var stack = view.subviews
    while let child = stack.popLast() {
      if child.isHidden || child.alpha < 0.01 || child.bounds.width < 1 || child.bounds.height < 1 { continue }
      if child.subviews.isEmpty { return true }
      stack.append(contentsOf: child.subviews)
    }
    return false
  }

  private func measureBlank() -> CGFloat {
    guard let window, let list = listView(in: window) else { return 0 }
    let viewport = list.convert(list.bounds, to: window)
    guard viewport.height > 0 else { return 0 }
    var spans: [(CGFloat, CGFloat)] = []
    var stack = list.subviews
    while let view = stack.popLast() {
      if view.isHidden || view.alpha < 0.01 { continue }
      let frame = view.convert(view.bounds, to: window)
      if frame.maxY <= viewport.minY || frame.minY >= viewport.maxY {
        // Off screen: a container can still hold on-screen rows only if it is taller than a row.
        if frame.height <= 310 { continue }
      }
      if abs(frame.width - viewport.width) < 40, Self.isRowHeight(frame.height) {
        if Self.hasDrawnLeaf(view) {
          spans.append((max(frame.minY, viewport.minY), min(frame.maxY, viewport.maxY)))
        }
        continue
      }
      stack.append(contentsOf: view.subviews)
    }
    spans.sort { $0.0 < $1.0 }
    var covered: CGFloat = 0
    var end = viewport.minY
    for (top, bottom) in spans where bottom > end {
      covered += bottom - max(top, end)
      end = bottom
    }
    return max(0, viewport.height - covered)
  }
}

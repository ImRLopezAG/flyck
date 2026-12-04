internal import NitroModules
internal import NitroUIRenderer
internal import SwiftUI
internal import UIKit

/// Measures what hosting a SwiftUI button costs against a UIKit one inside Nitro's layout.
final class HybridHostingProbe: HybridHostingProbeSpec {
  typealias AllowedChildrenType = Never

  let layoutNode = LayoutNode()
  private let hosted: HostedContent
  var view: HostedContainerView { hosted.container }
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  // Totals across every probe, which the harness reads and resets.
  private static var created = 0.0
  private static var creationMs = 0.0
  private static var measured = 0.0
  private static var measureMs = 0.0

  override init() throws {
    hosted = HostedContent(layoutNode: layoutNode)
    try super.init()
    hosted.onMeasure = { seconds in
      Self.measured += 1
      Self.measureMs += seconds * 1000
    }
  }

  // Props arrive one at a time; the control is rebuilt once after each update.
  private var needsBuild = true
  var toolkit: HostingToolkit = .classic { didSet { needsBuild = true } }
  var title = "" { didSet { needsBuild = true } }

  func afterUpdate() throws {
    guard needsBuild else { return }
    needsBuild = false
    let start = CACurrentMediaTime()
    switch toolkit {
    case .hosted:
      hosted.host(SwiftUI.Button(title) {}.buttonStyle(.bordered))
    case .classic:
      var configuration = UIButton.Configuration.bordered()
      configuration.title = title
      hosted.host(UIButton(configuration: configuration))
    }
    Self.created += 1
    Self.creationMs += (CACurrentMediaTime() - start) * 1000
  }

  func readTimings() throws -> HostingTimings {
    HostingTimings(created: Self.created, creationMs: Self.creationMs, measured: Self.measured, measureMs: Self.measureMs)
  }

  func resetTimings() throws {
    (Self.created, Self.creationMs, Self.measured, Self.measureMs) = (0, 0, 0, 0)
  }
}

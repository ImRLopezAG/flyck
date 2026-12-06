internal import NitroLayout
internal import NitroUIRenderer
internal import SwiftUI
internal import UIKit

/// The UIView of a Nitro view that hosts one control; the control fills its bounds.
final class HostedContainerView: UIView {
  fileprivate var content: UIView?

  override func layoutSubviews() {
    super.layoutSubviews()
    content?.frame = bounds
  }
}

/**
 * The shared base of nitro-router's native UI components: it owns the Nitro view's UIView and
 * gives the view's Yoga node the size of the hosted SwiftUI or UIKit control, so the control
 * sits in the same layout tree as the rest of the app without a wrapper of its own.
 */
final class HostedContent {
  let container = HostedContainerView()
  private let node: NLNodeRef
  private var sizeThatFits: ((CGSize) -> CGSize)?
  // Keeps the hosting controller alive; its view is what the container shows.
  private var controller: UIViewController?
  private var sizeObserver: (any NSObjectProtocol)?
  /// Called with the seconds each Yoga measurement of the content took.
  var onMeasure: ((CFTimeInterval) -> Void)?

  init(layoutNode: borrowing LayoutNode) {
    node = layoutNode.ref
    // The Nitro view owns both the node and this object, so the unretained pointer outlives
    // every synchronous measure callback.
    let pointer = Unmanaged.passUnretained(self).toOpaque()
    NLSetMeasureCallback(node, pointer) { pointer, width, widthMode, height, heightMode in
      guard let pointer else { fatalError("Missing hosted content") }
      let content = Unmanaged<HostedContent>.fromOpaque(pointer).takeUnretainedValue()
      return content.measure(width, widthMode, height, heightMode)
    }
    // Controls follow Dynamic Type, so every hosted control is measured again when it changes.
    sizeObserver = NotificationCenter.default.addObserver(
      forName: UIContentSizeCategory.didChangeNotification, object: nil, queue: .main
    ) { [weak self] _ in
      self?.container.content?.invalidateIntrinsicContentSize()
      self?.invalidate()
    }
  }

  deinit {
    if let sizeObserver { NotificationCenter.default.removeObserver(sizeObserver) }
  }

  /// Hosts a SwiftUI view.
  func host<Content: SwiftUI.View>(_ rootView: Content) {
    let controller = UIHostingController(rootView: rootView)
    controller.view.backgroundColor = .clear
    controller.sizingOptions = .intrinsicContentSize
    self.controller = controller
    show(controller.view) { controller.sizeThatFits(in: $0) }
  }

  /// Hosts a UIKit view.
  func host(_ view: UIView) {
    controller = nil
    show(view) { view.sizeThatFits($0) }
  }

  /// Asks Yoga to measure the content again, after a change to what it shows.
  func invalidate() {
    NLMarkDirty(node)
  }

  private func show(_ view: UIView, sizeThatFits: @escaping (CGSize) -> CGSize) {
    container.content?.removeFromSuperview()
    container.content = view
    container.addSubview(view)
    self.sizeThatFits = sizeThatFits
    invalidate()
  }

  private func measure(_ width: Float, _ widthMode: NLConstraintMode, _ height: Float, _ heightMode: NLConstraintMode) -> NLSize {
    guard let sizeThatFits else { return NLSize(width: 0, height: 0) }
    let start = CACurrentMediaTime()
    let available = CGSize(
      width: widthMode == NLMeasureUndefined ? .greatestFiniteMagnitude : CGFloat(width),
      height: heightMode == NLMeasureUndefined ? .greatestFiniteMagnitude : CGFloat(height)
    )
    let size = sizeThatFits(available)
    onMeasure?(CACurrentMediaTime() - start)
    return NLSize(
      width: Self.fit(Float(size.width), width, widthMode),
      height: Self.fit(Float(size.height), height, heightMode)
    )
  }

  private static func fit(_ measured: Float, _ available: Float, _ mode: NLConstraintMode) -> Float {
    switch mode {
    case NLMeasureExactly: return available
    case NLMeasureAtMost: return min(measured, available)
    default: return measured
    }
  }
}

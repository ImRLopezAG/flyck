internal import NitroModules
internal import NitroUIRenderer
internal import SwiftUI
internal import UIKit

/// The 0xRRGGBBAA number of a colour, the form the theme and JavaScript use.
private func rgbaNumber(_ color: UIColor) -> Double {
  var (red, green, blue, alpha): (CGFloat, CGFloat, CGFloat, CGFloat) = (0, 0, 0, 0)
  color.getRed(&red, green: &green, blue: &blue, alpha: &alpha)
  let byte = { (part: CGFloat) in UInt32((min(max(part, 0), 1) * 255).rounded()) }
  return Double(byte(red) << 24 | byte(green) << 16 | byte(blue) << 8 | byte(alpha))
}

/// A UIColorWell that opens the system colour picker and reports the colour picked.
final class HybridIosColorPicker: HybridIosColorPickerSpec {
  typealias AllowedChildrenType = Never

  let layoutNode = LayoutNode()
  private let hosted: HostedContent
  private let well = UIColorWell()
  var view: HostedContainerView { hosted.container }
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  override init() throws {
    hosted = HostedContent(layoutNode: layoutNode)
    try super.init()
    well.addAction(UIAction { [weak self] _ in self?.picked() }, for: .valueChanged)
    hosted.host(well)
  }

  var color = -1.0 { didSet { if color != shown { well.selectedColor = themeTint(color) } } }
  var title = "" { didSet { well.title = title.isEmpty ? nil : title } }
  var supportsAlpha = true { didSet { well.supportsAlpha = supportsAlpha } }
  var onChange: (any Callback<(Double), Void>)?
  private var shown = -1.0

  private func picked() {
    guard let selected = well.selectedColor else { return }
    shown = rgbaNumber(selected)
    report { try onChange?.callSync(shown) }
  }
}

/// A SwiftUI Gauge; it has no UIKit counterpart, and it never sits in a list.
final class HybridIosGauge: HybridIosGaugeSpec {
  typealias AllowedChildrenType = Never

  let layoutNode = LayoutNode()
  private let hosted: HostedContent
  var view: HostedContainerView { hosted.container }
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  override init() throws {
    hosted = HostedContent(layoutNode: layoutNode)
    try super.init()
  }

  private var needsUpdate = true
  var value = 0.0 { didSet { needsUpdate = true } }
  var minimum = 0.0 { didSet { needsUpdate = true } }
  var maximum = 1.0 { didSet { needsUpdate = true } }
  var label = "" { didSet { needsUpdate = true } }
  var gaugeStyle = "linear" { didSet { needsUpdate = true } }
  var tintColor = -1.0 { didSet { needsUpdate = true } }

  func afterUpdate() throws {
    guard needsUpdate else { return }
    needsUpdate = false
    let range = minimum...max(minimum, maximum)
    let clamped = min(max(value, range.lowerBound), range.upperBound)
    let tint = themeTint(tintColor).map { Color(uiColor: $0) } ?? .accentColor
    let gauge = Gauge(value: clamped, in: range) { Text(label) }.tint(tint)
    if gaugeStyle == "circular" {
      hosted.host(gauge.gaugeStyle(.accessoryCircularCapacity).accessibilityLabel(label))
    } else {
      hosted.host(gauge.gaugeStyle(.linearCapacity).accessibilityLabel(label))
    }
  }
}

/// A disclosure group's title row: a plain UIButton whose chevron points down while expanded.
final class HybridIosDisclosure: HybridIosDisclosureSpec {
  typealias AllowedChildrenType = Never

  let layoutNode = LayoutNode()
  private let hosted: HostedContent
  private let button = UIButton(type: .system)
  var view: HostedContainerView { hosted.container }
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  override init() throws {
    hosted = HostedContent(layoutNode: layoutNode)
    try super.init()
    button.contentHorizontalAlignment = .fill
    button.addAction(UIAction { [weak self] _ in
      guard let self else { return }
      report { try self.onToggle?.callSync(!self.expanded) }
    }, for: .touchUpInside)
    hosted.host(button)
  }

  private var needsUpdate = true
  var title = "" { didSet { needsUpdate = true } }
  var expanded = false { didSet { needsUpdate = true } }
  var tintColor = -1.0 { didSet { needsUpdate = true } }
  var onToggle: (any Callback<(Bool), Void>)?

  func afterUpdate() throws {
    guard needsUpdate else { return }
    needsUpdate = false
    var configuration = UIButton.Configuration.plain()
    configuration.title = title
    configuration.baseForegroundColor = .label
    configuration.image = UIImage(systemName: "chevron.right")?
      .withTintColor(themeTint(tintColor) ?? .tintColor, renderingMode: .alwaysOriginal)
    configuration.imagePlacement = .trailing
    configuration.contentInsets = NSDirectionalEdgeInsets(top: 10, leading: 0, bottom: 10, trailing: 0)
    configuration.titleAlignment = .leading
    button.configuration = configuration
    button.accessibilityValue = expanded ? "expanded" : "collapsed"
    UIView.animate(withDuration: 0.2) { [button, expanded] in
      button.imageView?.transform = expanded ? CGAffineTransform(rotationAngle: .pi / 2) : .identity
    }
    hosted.invalidate()
  }
}

/// Shows its children in a popover that points at the view the popover sits in.
final class HybridIosPopover: HybridIosPopoverSpec {
  typealias AllowedChildrenType = any NitroUIRenderer.View

  let view = UIView()
  let layoutNode = LayoutNode()
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []
  private let delegate = PopoverDelegate()
  private var popover: UIViewController?
  private weak var home: UIView?

  override init() throws {
    try super.init()
    view.isHidden = true
    delegate.owner = self
  }

  deinit {
    let popover = popover
    DispatchQueue.main.async { popover?.dismiss(animated: true) }
  }

  var open = false
  var onDismiss: (any Callback<(), Void>)?

  func afterUpdate() throws {
    if open, popover == nil { present() }
    if !open, let popover { close(popover, reporting: false) }
  }

  private func present() {
    guard let presenter = topViewController(), let anchor = view.superview else { return }
    let controller = PopoverController(content: view)
    controller.modalPresentationStyle = .popover
    home = anchor
    view.isHidden = false
    if let presentation = controller.popoverPresentationController {
      presentation.sourceView = anchor
      presentation.sourceRect = anchor.bounds
      presentation.delegate = delegate
    }
    popover = controller
    presenter.present(controller, animated: true)
  }

  /// Puts the view back where the renderer placed it, and reports a dismissal the user made.
  fileprivate func close(_ controller: UIViewController, reporting: Bool) {
    popover = nil
    if !controller.isBeingDismissed, controller.presentingViewController != nil { controller.dismiss(animated: true) }
    view.isHidden = true
    if let home { home.addSubview(view) } else { view.removeFromSuperview() }
    if reporting { report { try onDismiss?.callSync(()) } }
  }
}

/// Sizes the popover to its content and keeps the content inside the popover's safe area, clear of the arrow.
private final class PopoverController: UIViewController {
  private let content: UIView
  // The renderer places the content at its Yoga position, so it moves inside this frame instead.
  private let frame = UIView()

  init(content: UIView) {
    self.content = content
    super.init(nibName: nil, bundle: nil)
    preferredContentSize = CGSize(width: max(content.bounds.width, 1), height: 600)
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }

  override func viewDidLoad() {
    super.viewDidLoad()
    frame.addSubview(content)
    view.addSubview(frame)
  }

  override func viewDidLayoutSubviews() {
    super.viewDidLayoutSubviews()
    frame.frame = view.bounds.inset(by: view.safeAreaInsets)
    content.frame.origin = .zero
    // The popover opens tall so the content lays out at its natural height, then fits it.
    guard let extent = content.subviews.map(\.frame).reduce(nil, { $0?.union($1) ?? $1 }), extent.height > 0 else { return }
    let size = CGSize(width: extent.maxX, height: extent.maxY)
    if preferredContentSize != size { preferredContentSize = size }
  }
}

/// The popover's delegate; UIKit needs an NSObject, which a hybrid object cannot be.
private final class PopoverDelegate: NSObject, UIPopoverPresentationControllerDelegate {
  weak var owner: HybridIosPopover?

  // Keeps it a popover on iPhone instead of a full-screen sheet.
  func adaptivePresentationStyle(for controller: UIPresentationController, traitCollection: UITraitCollection) -> UIModalPresentationStyle {
    .none
  }

  func presentationControllerDidDismiss(_ presentationController: UIPresentationController) {
    owner?.close(presentationController.presentedViewController, reporting: true)
  }
}

/// A row whose children slide left on a swipe, revealing action buttons behind their trailing edge.
final class SwipeRowView: UIView {
  let actionsView = UIStackView()
  var offset: CGFloat = 0 { didSet { slide() } }

  override init(frame: CGRect) {
    super.init(frame: frame)
    clipsToBounds = true
    actionsView.axis = .horizontal
    actionsView.distribution = .fillEqually
    addSubview(actionsView)
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }

  var revealWidth: CGFloat { CGFloat(actionsView.arrangedSubviews.count) * 80 }

  override func didAddSubview(_ subview: UIView) {
    super.didAddSubview(subview)
    if subview !== actionsView { sendSubviewToBack(actionsView) }
    slide()
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    slide()
  }

  private func slide() {
    let shown = min(-offset, revealWidth)
    actionsView.frame = CGRect(x: bounds.width - max(shown, 0), y: 0, width: max(shown, 0), height: bounds.height)
    for child in subviews where child !== actionsView {
      child.transform = CGAffineTransform(translationX: offset, y: 0)
    }
  }
}

/// Reveals a row's trailing actions on a horizontal swipe and reports the one tapped.
final class HybridIosSwipeActions: HybridIosSwipeActionsSpec {
  typealias AllowedChildrenType = any NitroUIRenderer.View

  let view = SwipeRowView()
  let layoutNode = LayoutNode()
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []
  private let pan = SwipePanDelegate()
  private var start: CGFloat = 0

  override init() throws {
    try super.init()
    pan.owner = self
    let recognizer = UIPanGestureRecognizer(target: pan, action: #selector(SwipePanDelegate.panned(_:)))
    recognizer.delegate = pan
    view.addGestureRecognizer(recognizer)
    let tap = UITapGestureRecognizer(target: pan, action: #selector(SwipePanDelegate.tapped(_:)))
    tap.delegate = pan
    view.addGestureRecognizer(tap)
  }

  private var needsUpdate = true
  var actions: [IosSwipeAction] = [] { didSet { needsUpdate = true } }
  var tintColor = -1.0 { didSet { needsUpdate = true } }
  var onAction: (any Callback<(Double), Void>)?

  var isOpen: Bool { view.offset < 0 }

  func afterUpdate() throws {
    guard needsUpdate else { return }
    needsUpdate = false
    view.actionsView.arrangedSubviews.forEach { $0.removeFromSuperview() }
    for (index, action) in actions.enumerated() {
      var configuration = UIButton.Configuration.filled()
      configuration.title = action.title
      configuration.image = action.icon.flatMap { UIImage(systemName: $0) }
      configuration.imagePlacement = .top
      configuration.imagePadding = 4
      configuration.cornerStyle = .fixed
      configuration.background.cornerRadius = 0
      configuration.baseForegroundColor = .white
      configuration.baseBackgroundColor = themeTint(action.color)
        ?? (action.destructive == true ? .systemRed : themeTint(tintColor) ?? .systemBlue)
      let button = UIButton(configuration: configuration, primaryAction: UIAction { [weak self] _ in
        self?.chose(index)
      })
      button.accessibilityLabel = action.title
      view.actionsView.addArrangedSubview(button)
    }
    view.setNeedsLayout()
  }

  private func chose(_ index: Int) {
    settle(open: false)
    report { try onAction?.callSync(Double(index)) }
  }

  fileprivate func panned(_ recognizer: UIPanGestureRecognizer) {
    switch recognizer.state {
    case .began: start = view.offset
    case .changed:
      let next = start + recognizer.translation(in: view).x
      // Past the actions the row resists, like a table view row.
      let limit = -view.revealWidth
      view.offset = next < limit ? limit + (next - limit) / 3 : min(next, 0)
    default:
      let velocity = recognizer.velocity(in: view).x
      settle(open: velocity < -300 || (velocity <= 300 && view.offset < -view.revealWidth / 2))
    }
  }

  fileprivate func settle(open: Bool) {
    UIView.animate(withDuration: 0.25, delay: 0, options: [.curveEaseOut, .allowUserInteraction]) { [view] in
      view.offset = open ? -view.revealWidth : 0
    }
  }
}

/// The row's gesture target; UIKit needs an NSObject, which a hybrid object cannot be.
private final class SwipePanDelegate: NSObject, UIGestureRecognizerDelegate {
  weak var owner: HybridIosSwipeActions?

  @objc func panned(_ recognizer: UIPanGestureRecognizer) { owner?.panned(recognizer) }

  /// A tap on the slid row closes it instead of reaching the row's content.
  @objc func tapped(_ recognizer: UITapGestureRecognizer) { owner?.settle(open: false) }

  func gestureRecognizerShouldBegin(_ recognizer: UIGestureRecognizer) -> Bool {
    guard let owner else { return false }
    if let pan = recognizer as? UIPanGestureRecognizer {
      // Only horizontal drags; vertical ones keep scrolling the list.
      let velocity = pan.velocity(in: pan.view)
      return !owner.actions.isEmpty && abs(velocity.x) > abs(velocity.y)
    }
    guard owner.isOpen, let view = recognizer.view as? SwipeRowView else { return false }
    return !view.actionsView.frame.contains(recognizer.location(in: view))
  }
}

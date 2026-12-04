internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

/// The UIMenu for a control's entries; picking one reports its index.
func controlMenu(_ actions: [ControlMenuAction], select: @escaping (Int) -> Void) -> UIMenu {
  UIMenu(children: actions.enumerated().map { index, action in
    var attributes: UIMenuElement.Attributes = []
    if action.destructive == true { attributes.insert(.destructive) }
    if action.disabled == true { attributes.insert(.disabled) }
    let image = action.icon.flatMap { UIImage(systemName: $0) }
    return UIAction(title: action.title, image: image, attributes: attributes) { _ in select(index) }
  })
}

/// The theme's tint from its 0xRRGGBBAA number, or `nil` for the system tint.
func themeTint(_ rgba: Double) -> UIColor? {
  guard rgba >= 0, let value = UInt32(exactly: rgba) else { return nil }
  return UIColor(rgba: value)
}

/// Calls a JavaScript callback from a UIKit event, reporting what it throws.
func report(_ call: () throws -> Void) {
  do { try call() } catch { UIErrorHandler.report(error) }
}

/// A UIButton that tells JavaScript when its menu opens, so menu targets can start loading.
final class ControlUIButton: UIButton {
  var onMenuOpen: (() -> Void)?

  override func contextMenuInteraction(
    _ interaction: UIContextMenuInteraction,
    willDisplayMenuFor configuration: UIContextMenuConfiguration,
    animator: (any UIContextMenuInteractionAnimating)?
  ) {
    super.contextMenuInteraction(interaction, willDisplayMenuFor: configuration, animator: animator)
    onMenuOpen?()
  }
}

/// A UIButton styled by UIButton.Configuration; with menu entries it opens them as its primary action.
final class HybridControlButton: HybridControlButtonSpec {
  typealias AllowedChildrenType = Never

  let layoutNode = LayoutNode()
  private let hosted: HostedContent
  private let button = ControlUIButton(type: .system)
  var view: HostedContainerView { hosted.container }
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  override init() throws {
    hosted = HostedContent(layoutNode: layoutNode)
    try super.init()
    button.addAction(UIAction { [weak self] _ in report { try self?.onPress?.callSync(()) } }, for: .touchUpInside)
    button.addAction(UIAction { [weak self] _ in report { try self?.onPressIn?.callSync(()) } }, for: .touchDown)
    button.onMenuOpen = { [weak self] in report { try self?.onMenuOpen?.callSync(()) } }
    hosted.host(button)
  }

  // Props arrive one at a time; the button is restyled once after each update.
  private var needsUpdate = true
  var title = "" { didSet { needsUpdate = true } }
  var icon: String? { didSet { needsUpdate = true } }
  var iconOnly = false { didSet { needsUpdate = true } }
  var role = "normal" { didSet { needsUpdate = true } }
  var size = "medium" { didSet { needsUpdate = true } }
  var variant = "" { didSet { needsUpdate = true } }
  var disabled = false { didSet { needsUpdate = true } }
  var loading = false { didSet { needsUpdate = true } }
  var tintColor = -1.0 { didSet { needsUpdate = true } }
  var menu: [ControlMenuAction] = [] { didSet { needsUpdate = true } }
  var onPress: (any Callback<(), Void>)?
  var onPressIn: (any Callback<(), Void>)?
  var onMenuOpen: (any Callback<(), Void>)?
  var onMenuSelect: (any Callback<(Double), Void>)?

  func afterUpdate() throws {
    guard needsUpdate else { return }
    needsUpdate = false
    var configuration = Self.configuration(variant, role: role)
    configuration.title = iconOnly ? nil : title
    configuration.image = icon.flatMap { UIImage(systemName: $0) }
    configuration.imagePadding = 6
    configuration.showsActivityIndicator = loading
    configuration.buttonSize = switch size {
    case "small": .small
    case "large": .large
    default: .medium
    }
    if role == "destructive" { configuration.baseForegroundColor = .systemRed }
    button.configuration = configuration
    button.tintColor = themeTint(tintColor)
    button.isEnabled = !disabled && !loading
    button.accessibilityLabel = title
    button.menu = menu.isEmpty ? nil : controlMenu(menu) { [weak self] index in
      report { try self?.onMenuSelect?.callSync(Double(index)) }
    }
    button.showsMenuAsPrimaryAction = !menu.isEmpty
    hosted.invalidate()
  }

  private static func configuration(_ variant: String, role: String) -> UIButton.Configuration {
    switch variant {
    case "plain", "bar": return .plain()
    case "prominent": return .borderedProminent()
    case "glass":
      if #available(iOS 26.0, *) { return .glass() }
      return .bordered()
    case "bordered": return .bordered()
    default: return role == "cancel" ? .plain() : .bordered()
    }
  }
}

/// Hosts its children and opens a native context menu on long press over them.
final class HybridControlContextMenu: HybridControlContextMenuSpec {
  typealias AllowedChildrenType = any View

  let view = UIView()
  let layoutNode = LayoutNode()
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []
  private let delegate = ContextMenuDelegate()

  var menu: [ControlMenuAction] = []
  var onMenuOpen: (any Callback<(), Void>)?
  var onMenuSelect: (any Callback<(Double), Void>)?

  override init() throws {
    try super.init()
    delegate.owner = self
    view.addInteraction(UIContextMenuInteraction(delegate: delegate))
  }
}

/// The interaction's delegate; UIKit needs an NSObject, which a hybrid object cannot be.
private final class ContextMenuDelegate: NSObject, UIContextMenuInteractionDelegate {
  weak var owner: HybridControlContextMenu?

  func contextMenuInteraction(
    _ interaction: UIContextMenuInteraction,
    configurationForMenuAtLocation location: CGPoint
  ) -> UIContextMenuConfiguration? {
    guard let owner, !owner.menu.isEmpty else { return nil }
    let actions = owner.menu
    return UIContextMenuConfiguration(actionProvider: { _ in
      controlMenu(actions) { [weak owner] index in report { try owner?.onMenuSelect?.callSync(Double(index)) } }
    })
  }

  func contextMenuInteraction(
    _ interaction: UIContextMenuInteraction,
    willDisplayMenuFor configuration: UIContextMenuConfiguration,
    animator: (any UIContextMenuInteractionAnimating)?
  ) {
    report { try owner?.onMenuOpen?.callSync(()) }
  }
}

/// A UISegmentedControl sized by Yoga.
final class HybridControlSegmented: HybridControlSegmentedSpec {
  typealias AllowedChildrenType = Never

  let layoutNode = LayoutNode()
  private let hosted: HostedContent
  private let control = UISegmentedControl()
  var view: HostedContainerView { hosted.container }
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  override init() throws {
    hosted = HostedContent(layoutNode: layoutNode)
    try super.init()
    control.addAction(UIAction { [weak self] _ in
      guard let self else { return }
      let index = control.selectedSegmentIndex
      report { try self.onChange?.callSync(Double(index)) }
    }, for: .valueChanged)
    hosted.host(control)
  }

  private var needsUpdate = true
  var segments: [String] = [] { didSet { needsUpdate = true } }
  var selectedIndex = 0.0 { didSet { needsUpdate = true } }
  var disabled = false { didSet { needsUpdate = true } }
  var tintColor = -1.0 { didSet { needsUpdate = true } }
  var onChange: (any Callback<(Double), Void>)?

  func afterUpdate() throws {
    guard needsUpdate else { return }
    needsUpdate = false
    if control.numberOfSegments != segments.count || (0..<segments.count).contains(where: { control.titleForSegment(at: $0) != segments[$0] }) {
      control.removeAllSegments()
      for (index, title) in segments.enumerated() { control.insertSegment(withTitle: title, at: index, animated: false) }
      hosted.invalidate()
    }
    control.selectedSegmentIndex = segments.indices.contains(Int(selectedIndex)) ? Int(selectedIndex) : UISegmentedControl.noSegment
    control.isEnabled = !disabled
    control.selectedSegmentTintColor = themeTint(tintColor)
    let selectedText: [NSAttributedString.Key: Any]? = control.selectedSegmentTintColor == nil ? nil : [.foregroundColor: UIColor.white]
    control.setTitleTextAttributes(selectedText, for: .selected)
  }
}

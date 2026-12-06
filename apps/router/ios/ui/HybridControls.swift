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
    let style = Self.style(variant, role: role)
    let destructive = role == "destructive"
    let tint = themeTint(tintColor)
    var configuration = Self.configuration(style)
    configuration.title = iconOnly ? nil : title
    configuration.image = icon.flatMap { UIImage(systemName: $0) }
    configuration.imagePadding = 6
    configuration.titleAlignment = .center
    // An icon-only button is a circle, as Messages' send button is.
    if iconOnly { configuration.cornerStyle = .capsule }
    configuration.showsActivityIndicator = loading
    configuration.buttonSize = switch size {
    case "small": .small
    case "large": .large
    default: .medium
    }
    if destructive {
      switch style {
      // A destructive prominent button is a red fill with a white title, as in system sheets.
      case "prominent":
        configuration.baseBackgroundColor = .systemRed
        configuration.baseForegroundColor = .white
      // Tinted takes its pale fill from the base colour, so the fill goes pale red too.
      case "tinted":
        configuration.baseBackgroundColor = .systemRed
        configuration.baseForegroundColor = .systemRed
      default:
        configuration.baseForegroundColor = .systemRed
      }
    } else if style == "prominent", let tint {
      // A light tint, such as yellow, needs a dark title to stay readable.
      configuration.baseForegroundColor = Self.contrasting(tint)
    }
    button.configuration = configuration
    // Disabled buttons go gray whatever their role, as UIKit's own do.
    button.configurationUpdateHandler = { button in
      guard var updated = button.configuration else { return }
      if !button.isEnabled {
        updated.baseForegroundColor = .tertiaryLabel
        if style == "prominent" || style == "tinted" { updated.baseBackgroundColor = .tertiarySystemFill }
      }
      button.configuration = updated
    }
    if #available(iOS 15.0, *) { button.role = destructive ? .destructive : (role == "cancel" ? .cancel : .normal) }
    button.contentHorizontalAlignment = .center
    button.tintColor = tint
    button.isEnabled = !disabled && !loading
    button.accessibilityLabel = title
    button.menu = menu.isEmpty ? nil : controlMenu(menu) { [weak self] index in
      report { try self?.onMenuSelect?.callSync(Double(index)) }
    }
    button.showsMenuAsPrimaryAction = !menu.isEmpty
    hosted.invalidate()
  }

  /// White or black, whichever reads better on `color`.
  private static func contrasting(_ color: UIColor) -> UIColor {
    var red: CGFloat = 0, green: CGFloat = 0, blue: CGFloat = 0, alpha: CGFloat = 0
    color.resolvedColor(with: .current).getRed(&red, green: &green, blue: &blue, alpha: &alpha)
    func linear(_ channel: CGFloat) -> CGFloat {
      channel <= 0.03928 ? channel / 12.92 : pow((channel + 0.055) / 1.055, 2.4)
    }
    let luminance = 0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue)
    // System buttons keep a white title on mid tones such as systemBlue; only light fills such as
    // yellow take a black one.
    return luminance > 0.5 ? .black : .white
  }

  /// The style a variant names; the default is tinted, matching Android's tonal default, and a
  /// cancel button is plain.
  private static func style(_ variant: String, role: String) -> String {
    switch variant {
    case "plain", "bar": return "plain"
    case "prominent", "tinted", "bordered", "glass": return variant
    default: return role == "cancel" ? "plain" : "tinted"
    }
  }

  private static func configuration(_ style: String) -> UIButton.Configuration {
    switch style {
    case "plain": return .plain()
    case "prominent": return .borderedProminent()
    case "tinted": return .tinted()
    case "glass":
      if #available(iOS 26.0, *) { return .glass() }
      return .bordered()
    default: return .bordered()
    }
  }
}

/// Hosts its children and opens a native context menu on long press over them.
final class HybridControlContextMenu: HybridControlContextMenuSpec {
  typealias AllowedChildrenType = any View

  let view = AccessibleActionsView()
  let layoutNode = LayoutNode()
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []
  private let delegate = ContextMenuDelegate()

  var menu: [ControlMenuAction] = [] {
    didSet {
      // Each item is also a VoiceOver action on the row, so it works without the long press.
      view.accessibility.actions = menu.enumerated().compactMap { index, action in
        action.disabled == true ? nil : (action.title, { [weak self] in
          report { try self?.onMenuSelect?.callSync(Double(index)) }
        })
      }
    }
  }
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
    // iOS segments stay the system's gray and white whatever the app's tint.
    control.isEnabled = !disabled
  }
}

/// A view that hosts its children as a list row: it highlights while held and reports a press.
final class RowView: UIView {
  var pressable = false
  var onPress: (() -> Void)?
  private var highlighted = false {
    didSet { backgroundColor = highlighted ? .systemGray4 : nil }
  }

  override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent?) {
    super.touchesBegan(touches, with: event)
    if pressable { highlighted = true }
  }

  override func touchesMoved(_ touches: Set<UITouch>, with event: UIEvent?) {
    super.touchesMoved(touches, with: event)
    guard pressable, let touch = touches.first else { return }
    highlighted = bounds.insetBy(dx: -20, dy: -20).contains(touch.location(in: self))
  }

  override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent?) {
    super.touchesEnded(touches, with: event)
    guard pressable else { return }
    let inside = highlighted
    // The highlight fades out as a table row's does.
    UIView.animate(withDuration: 0.25) { self.highlighted = false }
    if inside { onPress?() }
  }

  override func touchesCancelled(_ touches: Set<UITouch>, with event: UIEvent?) {
    super.touchesCancelled(touches, with: event)
    highlighted = false
  }
}

/// Hosts its children in a ``RowView``.
final class HybridControlRow: HybridControlRowSpec {
  typealias AllowedChildrenType = any View

  private let row = RowView()
  var view: UIView { row }
  let layoutNode = LayoutNode()
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  override init() throws {
    try super.init()
    row.onPress = { [weak self] in report { try self?.onPress?.callSync(()) } }
  }

  var pressable = false {
    didSet {
      row.pressable = pressable
      describe()
    }
  }
  var onPress: (any Callback<(), Void>)?
  var accessibilityLabel = "" { didSet { describe() } }
  var accessibilityState = "" { didSet { describe() } }
  var accessibilityDisabled = false { didSet { describe() } }

  /// VoiceOver reads a row as one element: its label, then its state, as a button when it is pressable.
  private func describe() {
    let labelled = !accessibilityLabel.isEmpty
    // Without a label the row's own views stay separate elements, so a switch in it stays reachable.
    row.isAccessibilityElement = labelled
    row.accessibilityLabel = labelled ? accessibilityLabel : nil
    var traits: UIAccessibilityTraits = pressable ? .button : []
    if accessibilityState == "selected" { traits.insert(.selected) }
    if accessibilityDisabled { traits.insert(.notEnabled) }
    row.accessibilityTraits = traits
    row.accessibilityValue = switch accessibilityState {
    case "checked": NSLocalizedString("Checked", comment: "A checked row, read by VoiceOver")
    case "unchecked": NSLocalizedString("Not checked", comment: "An unchecked row, read by VoiceOver")
    case "mixed": NSLocalizedString("Partially checked", comment: "A partly checked row, read by VoiceOver")
    default: nil
    }
  }
}

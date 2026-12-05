internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

/// A UISwitch sized by Yoga.
final class HybridControlSwitch: HybridControlSwitchSpec {
  typealias AllowedChildrenType = Never

  let layoutNode = LayoutNode()
  private let hosted: HostedContent
  private let control = UISwitch()
  var view: HostedContainerView { hosted.container }
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  override init() throws {
    hosted = HostedContent(layoutNode: layoutNode)
    try super.init()
    control.addAction(UIAction { [weak self] _ in
      guard let self else { return }
      let isOn = control.isOn
      // Controlled: the switch shows what JavaScript says, so it goes back until the prop arrives.
      control.setOn(value, animated: false)
      report { try self.onChange?.callSync(isOn) }
    }, for: .valueChanged)
    hosted.host(control)
  }

  var value = false { didSet { control.setOn(value, animated: true) } }
  var title = "" { didSet { control.accessibilityLabel = title } }
  var disabled = false { didSet { control.isEnabled = !disabled } }
  var tintColor = -1.0 { didSet { control.onTintColor = themeTint(tintColor) } }
  var onChange: (any Callback<(Bool), Void>)?
}

/// A UISlider sized by Yoga; with a step it snaps to it.
final class HybridControlSlider: HybridControlSliderSpec {
  typealias AllowedChildrenType = Never

  let layoutNode = LayoutNode()
  private let hosted: HostedContent
  private let control = UISlider()
  var view: HostedContainerView { hosted.container }
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  override init() throws {
    hosted = HostedContent(layoutNode: layoutNode)
    try super.init()
    control.addAction(UIAction { [weak self] _ in
      guard let self else { return }
      var next = Double(control.value)
      if step > 0 { next = minimum + ((next - minimum) / step).rounded() * step }
      control.value = Float(next)
      if next != reported {
        reported = next
        report { try self.onChange?.callSync(next) }
      }
    }, for: .valueChanged)
    hosted.host(control)
  }

  private var reported = 0.0
  var value = 0.0 { didSet { reported = value; control.value = Float(value) } }
  var minimum = 0.0 { didSet { control.minimumValue = Float(minimum) } }
  var maximum = 1.0 { didSet { control.maximumValue = Float(maximum) } }
  var step = 0.0
  var disabled = false { didSet { control.isEnabled = !disabled } }
  var tintColor = -1.0 { didSet { control.minimumTrackTintColor = themeTint(tintColor) } }
  var onChange: (any Callback<(Double), Void>)?

  func afterUpdate() throws {
    control.value = Float(value)
  }
}

/// A pop-up UIButton whose menu picks one option and shows it as the title.
final class HybridControlPicker: HybridControlPickerSpec {
  typealias AllowedChildrenType = Never

  let layoutNode = LayoutNode()
  private let hosted: HostedContent
  private let button = UIButton(configuration: .bordered())
  var view: HostedContainerView { hosted.container }
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  override init() throws {
    hosted = HostedContent(layoutNode: layoutNode)
    try super.init()
    button.showsMenuAsPrimaryAction = true
    button.changesSelectionAsPrimaryAction = true
    hosted.host(button)
  }

  private var needsUpdate = true
  var title = "" { didSet { needsUpdate = true } }
  var options: [String] = [] { didSet { needsUpdate = true } }
  var selectedIndex = 0.0 { didSet { needsUpdate = true } }
  var disabled = false { didSet { needsUpdate = true } }
  var tintColor = -1.0 { didSet { needsUpdate = true } }
  var onChange: (any Callback<(Double), Void>)?

  func afterUpdate() throws {
    guard needsUpdate else { return }
    needsUpdate = false
    let selected = Int(selectedIndex)
    button.menu = UIMenu(children: options.enumerated().map { index, option in
      UIAction(title: option, state: index == selected ? .on : .off) { [weak self] _ in
        guard let self else { return }
        // Controlled: the menu shows what JavaScript says, so it is rebuilt when the prop arrives.
        needsUpdate = true
        report { try self.onChange?.callSync(Double(index)) }
        try? afterUpdate()
      }
    })
    var configuration = UIButton.Configuration.bordered()
    configuration.title = options.indices.contains(selected) ? options[selected] : title
    // The pop-up button draws its own chevrons.
    button.configuration = configuration
    button.tintColor = themeTint(tintColor)
    button.isEnabled = !disabled
    button.accessibilityLabel = title.isEmpty ? nil : title
    button.accessibilityValue = configuration.title
    hosted.invalidate()
  }
}

/// A UIDatePicker, compact by default.
final class HybridControlDatePicker: HybridControlDatePickerSpec {
  typealias AllowedChildrenType = Never

  let layoutNode = LayoutNode()
  private let hosted: HostedContent
  private let picker = UIDatePicker()
  var view: HostedContainerView { hosted.container }
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  override init() throws {
    hosted = HostedContent(layoutNode: layoutNode)
    try super.init()
    picker.addAction(UIAction { [weak self] _ in
      guard let self else { return }
      let millis = picker.date.timeIntervalSince1970 * 1000
      report { try self.onChange?.callSync(millis) }
    }, for: .valueChanged)
    hosted.host(picker)
  }

  private var needsUpdate = true
  var value = 0.0 { didSet { needsUpdate = true } }
  var mode = "date" { didSet { needsUpdate = true } }
  var minimum = Double.nan { didSet { needsUpdate = true } }
  var maximum = Double.nan { didSet { needsUpdate = true } }
  var pickerStyle = "compact" { didSet { needsUpdate = true } }
  var disabled = false { didSet { needsUpdate = true } }
  var tintColor = -1.0 { didSet { needsUpdate = true } }
  var onChange: (any Callback<(Double), Void>)?

  func afterUpdate() throws {
    guard needsUpdate else { return }
    needsUpdate = false
    picker.datePickerMode = switch mode {
    case "time": .time
    case "datetime": .dateAndTime
    default: .date
    }
    picker.preferredDatePickerStyle = switch pickerStyle {
    case "inline": .inline
    case "wheels": .wheels
    default: .compact
    }
    picker.minimumDate = minimum.isNaN ? nil : Date(timeIntervalSince1970: minimum / 1000)
    picker.maximumDate = maximum.isNaN ? nil : Date(timeIntervalSince1970: maximum / 1000)
    picker.date = Date(timeIntervalSince1970: value / 1000)
    picker.isEnabled = !disabled
    picker.tintColor = themeTint(tintColor)
    hosted.invalidate()
  }
}

/// A UIProgressView for known progress, a UIActivityIndicatorView otherwise.
final class HybridControlProgress: HybridControlProgressSpec {
  typealias AllowedChildrenType = Never

  let layoutNode = LayoutNode()
  private let hosted: HostedContent
  private let bar = UIProgressView(progressViewStyle: .default)
  private let spinner = UIActivityIndicatorView(style: .medium)
  var view: HostedContainerView { hosted.container }
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  override init() throws {
    hosted = HostedContent(layoutNode: layoutNode)
    try super.init()
    spinner.startAnimating()
    hosted.host(spinner)
  }

  private var needsUpdate = true
  var progress = -1.0 { didSet { needsUpdate = true } }
  var variant = "" { didSet { needsUpdate = true } }
  var tintColor = -1.0 { didSet { needsUpdate = true } }

  func afterUpdate() throws {
    guard needsUpdate else { return }
    needsUpdate = false
    let showsBar = progress >= 0 && variant != "circular"
    let shown: UIView = showsBar ? bar : spinner
    if shown.superview == nil { hosted.host(shown) }
    bar.progress = Float(min(max(progress, 0), 1))
    bar.progressTintColor = themeTint(tintColor)
    spinner.color = themeTint(tintColor)
    shown.accessibilityValue = progress >= 0 ? "\(Int(progress * 100))%" : nil
  }
}

/// A UITextField; `secure` hides what is typed.
final class HybridControlTextField: HybridControlTextFieldSpec {
  typealias AllowedChildrenType = Never

  let layoutNode = LayoutNode()
  private let hosted: HostedContent
  private let field = UITextField()
  private let delegate = TextFieldDelegate()
  var view: HostedContainerView { hosted.container }
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  override init() throws {
    hosted = HostedContent(layoutNode: layoutNode)
    try super.init()
    field.borderStyle = .roundedRect
    field.addAction(UIAction { [weak self] _ in
      guard let self else { return }
      let text = field.text ?? ""
      report { try self.onChangeText?.callSync(text) }
    }, for: .editingChanged)
    delegate.owner = self
    field.delegate = delegate
    hosted.host(field)
  }

  /// The return key: submits, and hides the keyboard unless focus moves on to the next field.
  fileprivate func returnPressed() {
    let text = field.text ?? ""
    report { try onSubmit?.callSync(text) }
    if returnKeyType != "next" { field.resignFirstResponder() }
  }

  var returnKeyType = "default" {
    didSet {
      field.returnKeyType = switch returnKeyType {
      case "done": .done
      case "next": .next
      case "go": .go
      case "search": .search
      case "send": .send
      default: .default
      }
      field.reloadInputViews()
    }
  }

  func focus() throws -> Bool {
    field.becomeFirstResponder()
  }

  var value = "" { didSet { if field.text != value { field.text = value } } }
  var placeholder = "" { didSet { field.placeholder = placeholder } }
  var secure = false {
    didSet {
      field.isSecureTextEntry = secure
      field.textContentType = secure ? .password : nil
    }
  }
  var disabled = false { didSet { field.isEnabled = !disabled } }
  var keyboardType = "default" {
    didSet {
      field.keyboardType = switch keyboardType {
      case "email": .emailAddress
      case "number": .decimalPad
      case "phone": .phonePad
      case "url": .URL
      default: .default
      }
    }
  }
  var tintColor = -1.0 { didSet { field.tintColor = themeTint(tintColor) } }
  var onChangeText: (any Callback<(String), Void>)?
  var onSubmit: (any Callback<(String), Void>)?
}

/// A minimal UISearchBar.
final class HybridControlSearchBar: HybridControlSearchBarSpec {
  typealias AllowedChildrenType = Never

  let layoutNode = LayoutNode()
  private let hosted: HostedContent
  private let bar = UISearchBar()
  private let delegate = SearchBarDelegate()
  var view: HostedContainerView { hosted.container }
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  override init() throws {
    hosted = HostedContent(layoutNode: layoutNode)
    try super.init()
    bar.searchBarStyle = .minimal
    delegate.owner = self
    bar.delegate = delegate
    hosted.host(bar)
  }

  var value = "" { didSet { if bar.text != value { bar.text = value } } }
  var placeholder = "" { didSet { bar.placeholder = placeholder } }
  var docked = false
  var tintColor = -1.0 { didSet { bar.tintColor = themeTint(tintColor) } }
  var onChangeText: (any Callback<(String), Void>)?
  var onSubmit: (any Callback<(String), Void>)?
}

/// The search bar's delegate; UIKit needs an NSObject, which a hybrid object cannot be.
private final class TextFieldDelegate: NSObject, UITextFieldDelegate {
  weak var owner: HybridControlTextField?

  func textFieldShouldReturn(_ textField: UITextField) -> Bool {
    owner?.returnPressed()
    return false
  }
}

private final class SearchBarDelegate: NSObject, UISearchBarDelegate {
  weak var owner: HybridControlSearchBar?

  func searchBar(_ searchBar: UISearchBar, textDidChange searchText: String) {
    report { try owner?.onChangeText?.callSync(searchText) }
  }

  func searchBarSearchButtonClicked(_ searchBar: UISearchBar) {
    searchBar.resignFirstResponder()
    let text = searchBar.text ?? ""
    report { try owner?.onSubmit?.callSync(text) }
  }
}

/// The view controller presented by the topmost one in the key window.
func topViewController() -> UIViewController? {
  let window = UIApplication.shared.connectedScenes
    .compactMap { ($0 as? UIWindowScene)?.keyWindow }
    .first
  var top = window?.rootViewController
  while let presented = top?.presentedViewController, !presented.isBeingDismissed { top = presented }
  return top
}

/// Shows its children in a sheet while `open`; the view goes back to its place, hidden, when it closes.
final class HybridControlBottomSheet: HybridControlBottomSheetSpec {
  typealias AllowedChildrenType = any View

  let view = UIView()
  let layoutNode = LayoutNode()
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []
  private let delegate = SheetDelegate()
  private var sheet: UIViewController?
  private weak var home: UIView?

  override init() throws {
    try super.init()
    view.isHidden = true
    delegate.owner = self
  }

  deinit {
    let sheet = sheet
    DispatchQueue.main.async { sheet?.dismiss(animated: true) }
  }

  var open = false
  var detents: [String] = []
  var onDismiss: (any Callback<(), Void>)?

  func afterUpdate() throws {
    if open, sheet == nil { present() }
    if !open, let sheet { close(sheet, reporting: false) }
  }

  private func present() {
    guard let presenter = topViewController() else { return }
    let controller = UIViewController()
    controller.view.backgroundColor = .systemBackground
    home = view.superview
    controller.view.addSubview(view)
    view.isHidden = false
    if let presentation = controller.sheetPresentationController {
      let wanted = detents.isEmpty ? ["medium", "large"] : detents
      presentation.detents = wanted.map { $0 == "large" ? .large() : .medium() }
      presentation.prefersGrabberVisible = true
      presentation.delegate = delegate
    }
    sheet = controller
    presenter.present(controller, animated: true)
  }

  /// Puts the view back where the renderer placed it, and reports a dismissal the user made.
  fileprivate func close(_ controller: UIViewController, reporting: Bool) {
    sheet = nil
    if !controller.isBeingDismissed, controller.presentingViewController != nil { controller.dismiss(animated: true) }
    view.isHidden = true
    if let home { home.addSubview(view) } else { view.removeFromSuperview() }
    if reporting { report { try onDismiss?.callSync(()) } }
  }
}

/// The sheet's delegate; UIKit needs an NSObject, which a hybrid object cannot be.
private final class SheetDelegate: NSObject, UISheetPresentationControllerDelegate {
  weak var owner: HybridControlBottomSheet?

  func presentationControllerDidDismiss(_ presentationController: UIPresentationController) {
    owner?.close(presentationController.presentedViewController, reporting: true)
  }
}

/// Reports an action sheet shown as an iPad popover as cancelled when a tap outside dismisses it.
/// With a cancel action UIKit runs that action instead, so this only matters without one; a
/// picked action dismisses the popover in code, which does not call this.
private final class PopoverCancelDelegate: NSObject, UIPopoverPresentationControllerDelegate {
  private let cancelled: () -> Void

  init(cancelled: @escaping () -> Void) {
    self.cancelled = cancelled
  }

  func popoverPresentationControllerDidDismissPopover(_ popoverPresentationController: UIPopoverPresentationController) {
    cancelled()
  }
}

private var popoverCancelKey: UInt8 = 0

/// UIAlertController alerts and action sheets that report the chosen action's index once.
final class HybridControlDialogs: HybridControlDialogsSpec {
  func show(
    style: String,
    title: String,
    message: String,
    actions: [ControlDialogAction],
    tintColor: Double,
    onResult: any Callback<(Double), Void>
  ) throws {
    DispatchQueue.main.async {
      let sheet = style == "actionSheet"
      let controller = UIAlertController(
        title: title.isEmpty ? nil : title,
        message: message.isEmpty ? nil : message,
        preferredStyle: sheet ? .actionSheet : .alert
      )
      for (index, action) in actions.enumerated() {
        let role: UIAlertAction.Style = switch action.role {
        case "destructive": .destructive
        case "cancel": .cancel
        default: .default
        }
        controller.addAction(UIAlertAction(title: action.title, style: role) { _ in
          report { try onResult.callSync(Double(index)) }
        })
      }
      if actions.isEmpty {
        controller.addAction(UIAlertAction(title: "OK", style: .default) { _ in report { try onResult.callSync(0) } })
      }
      controller.view.tintColor = themeTint(tintColor)
      guard let presenter = topViewController() else {
        report { try onResult.callSync(-1) }
        return
      }
      // iPad shows an action sheet as a popover, which needs a place to point at.
      if let popover = controller.popoverPresentationController {
        popover.sourceView = presenter.view
        popover.sourceRect = CGRect(x: presenter.view.bounds.midX, y: presenter.view.bounds.maxY, width: 0, height: 0)
        popover.permittedArrowDirections = []
        if !actions.contains(where: { $0.role == "cancel" }) {
          // The popover's delegate is weak, so the controller keeps it alive.
          let delegate = PopoverCancelDelegate { report { try onResult.callSync(-1) } }
          popover.delegate = delegate
          objc_setAssociatedObject(controller, &popoverCancelKey, delegate, .OBJC_ASSOCIATION_RETAIN_NONATOMIC)
        }
      }
      presenter.present(controller, animated: true)
    }
  }
}

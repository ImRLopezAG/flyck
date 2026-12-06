internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

/**
 * A text field laid out the way iOS lays out its own: a body-font input that follows Dynamic Type,
 * borderless inside a list row with its label as the row's leading title, or a filled 10-point
 * field on its own; a footnote under it for an error or supporting text. Multiline input is a
 * UITextView that grows a line at a time up to its limit, then scrolls.
 */
final class TextFieldView: UIView {
  let field = UITextField()
  let textView = UITextView()
  private let placeholderLabel = UILabel()
  private let titleLabel = UILabel()
  private let messageLabel = UILabel()
  private let background = UIView()

  var multiline = false { didSet { update() } }
  var maxLines = 0 { didSet { update() } }
  var borderless = false { didSet { update() } }
  var label = "" { didSet { update() } }
  var error = "" { didSet { update() } }
  var helper = "" { didSet { update() } }
  var placeholder = "" { didSet { update() } }
  /// The text's size in points at the default text size, or 0 for the body style's.
  var fontSize: CGFloat = 0 { didSet { update() } }
  var fontWeight: UIFont.Weight? { didSet { update() } }

  /// The input's font: the body style, or the size and weight asked for, scaled with Dynamic Type.
  var inputFont: UIFont {
    if fontSize <= 0 && fontWeight == nil { return .preferredFont(forTextStyle: .body) }
    let base = UIFont.systemFont(
      ofSize: fontSize > 0 ? fontSize : UIFont.preferredFont(forTextStyle: .body, compatibleWith: .init(preferredContentSizeCategory: .large)).pointSize,
      weight: fontWeight ?? .regular)
    return UIFontMetrics(forTextStyle: .body).scaledFont(for: base, compatibleWith: traitCollection)
  }

  /// The horizontal padding inside a filled field.
  private var inset: CGFloat { borderless ? 0 : 12 }
  private let titleGap: CGFloat = 12
  private let messageGap: CGFloat = 6

  override init(frame: CGRect) {
    super.init(frame: frame)
    background.layer.cornerRadius = 10
    background.layer.cornerCurve = .continuous
    background.isUserInteractionEnabled = false
    addSubview(background)
    addSubview(field)
    addSubview(textView)
    field.font = .preferredFont(forTextStyle: .body)
    field.adjustsFontForContentSizeCategory = true
    field.borderStyle = .none
    // Text and placeholder stay at the body size and truncate rather than shrink.
    field.adjustsFontSizeToFitWidth = false
    textView.font = .preferredFont(forTextStyle: .body)
    textView.adjustsFontForContentSizeCategory = true
    textView.backgroundColor = .clear
    textView.textContainerInset = UIEdgeInsets(top: 11, left: 0, bottom: 11, right: 0)
    textView.textContainer.lineFragmentPadding = 0
    textView.isScrollEnabled = false
    placeholderLabel.font = .preferredFont(forTextStyle: .body)
    placeholderLabel.adjustsFontForContentSizeCategory = true
    placeholderLabel.textColor = .placeholderText
    placeholderLabel.numberOfLines = 1
    textView.addSubview(placeholderLabel)
    titleLabel.font = .preferredFont(forTextStyle: .body)
    titleLabel.adjustsFontForContentSizeCategory = true
    titleLabel.textColor = .label
    addSubview(titleLabel)
    messageLabel.font = .preferredFont(forTextStyle: .footnote)
    messageLabel.adjustsFontForContentSizeCategory = true
    messageLabel.numberOfLines = 0
    addSubview(messageLabel)
    update()
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) { fatalError("init(coder:) is not supported") }

  /// The input showing now: the text view when multiline, the field otherwise.
  var input: UIView { multiline ? textView : field }

  var text: String {
    get { (multiline ? textView.text : field.text) ?? "" }
    set {
      if field.text != newValue { field.text = newValue }
      if textView.text != newValue { textView.text = newValue }
      placeholderLabel.isHidden = !newValue.isEmpty
    }
  }

  /// Called once the view is in a window.
  var onWindow: (() -> Void)?

  override func didMoveToWindow() {
    super.didMoveToWindow()
    if window != nil { onWindow?() }
  }

  func textChanged() {
    placeholderLabel.isHidden = !textView.text.isEmpty
    setNeedsLayout()
  }

  /// A row's leading title; at the accessibility text sizes it moves above the field, as in Settings.
  private var showsTitle: Bool {
    borderless && !label.isEmpty && !traitCollection.preferredContentSizeCategory.isAccessibilityCategory
  }
  private var showsLabelAbove: Bool { !label.isEmpty && !showsTitle }
  private var message: String { error.isEmpty ? helper : error }

  private func update() {
    let font = inputFont
    if field.font != font { field.font = font }
    if textView.font != font { textView.font = font }
    placeholderLabel.font = font
    field.isHidden = multiline
    textView.isHidden = !multiline
    background.backgroundColor = borderless ? .clear : .tertiarySystemFill
    field.attributedPlaceholder = placeholder.isEmpty ? nil : NSAttributedString(
      string: placeholder,
      attributes: [.foregroundColor: UIColor.placeholderText, .font: font]
    )
    placeholderLabel.text = placeholder
    titleLabel.text = label
    titleLabel.isHidden = label.isEmpty
    titleLabel.font = .preferredFont(forTextStyle: showsTitle ? .body : .subheadline)
    titleLabel.numberOfLines = showsTitle ? 1 : 0
    titleLabel.textColor = showsTitle || borderless ? .label : .secondaryLabel
    messageLabel.text = message
    messageLabel.isHidden = message.isEmpty
    messageLabel.textColor = error.isEmpty ? .secondaryLabel : .systemRed
    field.accessibilityLabel = label.isEmpty ? nil : label
    textView.accessibilityLabel = label.isEmpty ? nil : label
    field.accessibilityHint = message.isEmpty ? nil : message
    textView.accessibilityHint = message.isEmpty ? nil : message
    setNeedsLayout()
  }

  private var lineHeight: CGFloat { inputFont.lineHeight }

  /// A single-line input's height: the body line with the system's 11-point padding, at least 44.
  private var singleLineHeight: CGFloat { max(44, ceil(lineHeight + 22)) }

  private func inputHeight(width: CGFloat) -> CGFloat {
    guard multiline else { return singleLineHeight }
    let fitting = textView.sizeThatFits(CGSize(width: max(width, 1), height: .greatestFiniteMagnitude)).height
    let limit = maxLines > 0 ? ceil(lineHeight * CGFloat(maxLines) + 22) : .greatestFiniteMagnitude
    return max(singleLineHeight, min(ceil(fitting), limit))
  }

  /// The width the leading title takes in a row: its text, at most 40% of the row.
  private func titleWidth(_ width: CGFloat) -> CGFloat {
    guard showsTitle else { return 0 }
    // A shared column, about six and a half body widths, so the values of a section's fields
    // line up as in Settings; a longer label widens its own row up to 40%.
    let column = ceil(UIFont.preferredFont(forTextStyle: .body).pointSize * 6.5)
    let natural = ceil(titleLabel.sizeThatFits(CGSize(width: width, height: 44)).width)
    return min(max(natural, column), width * 0.4)
  }

  private func labelHeight(_ width: CGFloat) -> CGFloat {
    guard showsLabelAbove else { return 0 }
    // A stacked label in a row keeps the row's top padding above it.
    let top: CGFloat = borderless ? 11 : 0
    return top + ceil(titleLabel.sizeThatFits(CGSize(width: width, height: .greatestFiniteMagnitude)).height) + messageGap
  }

  override func traitCollectionDidChange(_ previous: UITraitCollection?) {
    super.traitCollectionDidChange(previous)
    update()
  }

  private func messageHeight(_ width: CGFloat) -> CGFloat {
    message.isEmpty ? 0 : messageGap + (borderless ? 11 : 0) + ceil(messageLabel.sizeThatFits(CGSize(width: width - inset * 2, height: .greatestFiniteMagnitude)).height)
  }

  override func sizeThatFits(_ size: CGSize) -> CGSize {
    let width = size.width == .greatestFiniteMagnitude ? 320 : size.width
    let title = titleWidth(width)
    let inputWidth = width - inset * 2 - (title > 0 ? title + titleGap : 0)
    let height = labelHeight(width) + inputHeight(width: inputWidth) + messageHeight(width)
    return CGSize(width: width, height: height)
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    let width = bounds.width
    var y: CGFloat = 0
    if showsLabelAbove {
      let top: CGFloat = borderless ? 11 : 0
      let height = labelHeight(width) - messageGap - top
      titleLabel.frame = CGRect(x: 0, y: top, width: width, height: height)
      y = top + height + messageGap
    }
    let title = titleWidth(width)
    let leading = inset + (title > 0 ? title + titleGap : 0)
    let inputWidth = width - leading - inset
    let height = inputHeight(width: inputWidth)
    background.frame = CGRect(x: 0, y: y, width: width, height: height)
    if showsTitle { titleLabel.frame = CGRect(x: 0, y: y, width: title, height: singleLineHeight) }
    let frame = CGRect(x: leading, y: y, width: inputWidth, height: height)
    field.frame = frame
    textView.frame = frame
    textView.isScrollEnabled = multiline && maxLines > 0 && height < ceil(textView.sizeThatFits(CGSize(width: inputWidth, height: .greatestFiniteMagnitude)).height)
    placeholderLabel.frame = CGRect(x: 0, y: 11, width: inputWidth, height: ceil(lineHeight))
    if !message.isEmpty {
      let top = y + height + messageGap
      // A row's bottom padding stays under the message.
      messageLabel.frame = CGRect(x: inset, y: top, width: width - inset * 2, height: bounds.height - top - (borderless ? 11 : 0))
    }
  }
}

/// A text field: a UITextField, or a UITextView when multiline, inside a ``TextFieldView``.
final class HybridControlTextField: HybridControlTextFieldSpec {
  typealias AllowedChildrenType = Never

  let layoutNode = LayoutNode()
  private let hosted: HostedContent
  private let content = TextFieldView()
  private let delegate = TextFieldDelegate()
  private var measuredInputHeight: CGFloat = 0
  private var observers: [NSObjectProtocol] = []

  deinit { observers.forEach(NotificationCenter.default.removeObserver) }
  var view: HostedContainerView { hosted.container }
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  override init() throws {
    hosted = HostedContent(layoutNode: layoutNode)
    try super.init()
    content.field.addAction(UIAction { [weak self] _ in
      guard let self else { return }
      let text = content.field.text ?? ""
      report { try self.onChangeText?.callSync(text) }
    }, for: .editingChanged)
    delegate.owner = self
    content.field.delegate = delegate
    content.textView.delegate = delegate
    hosted.host(content)
    _ = TextFieldKeyboard.shared
    observers = [
      NotificationCenter.default.addObserver(
        forName: UIResponder.keyboardDidShowNotification, object: nil, queue: .main
      ) { [weak self] _ in self?.revealCaret() },
      NotificationCenter.default.addObserver(
        forName: UIContentSizeCategory.didChangeNotification, object: nil, queue: .main
      ) { [weak self] _ in self?.relayout() },
    ]
  }

  /// Asks Yoga to measure again, as the text size, a message or the number of lines changed.
  private func relayout() {
    content.setNeedsLayout()
    hosted.invalidate()
  }

  fileprivate func textViewChanged() {
    content.textChanged()
    let text = content.textView.text ?? ""
    report { try onChangeText?.callSync(text) }
    let height = content.textView.sizeThatFits(CGSize(width: content.textView.bounds.width, height: .greatestFiniteMagnitude)).height
    if height != measuredInputHeight {
      measuredInputHeight = height
      hosted.invalidate()
    }
    // Keeps the caret line in view once the field scrolls.
    if let range = content.textView.selectedTextRange {
      content.textView.scrollRectToVisible(content.textView.caretRect(for: range.end), animated: false)
    }
    revealCaret()
  }

  /// Scrolls the scroll view the field is in so the caret stays a line above the keyboard, as Notes
  /// does while typing at the end of a long note. It runs after the field grows to its new height.
  func revealCaret() {
    DispatchQueue.main.async { [weak self] in
      guard let self else { return }
      let input = content.input
      guard input.isFirstResponder else { return }
      let caret: CGRect
      if let textView = input as? UITextView, let range = textView.selectedTextRange {
        caret = textView.caretRect(for: range.end)
      } else if let field = input as? UITextField, let range = field.selectedTextRange {
        caret = field.caretRect(for: range.end)
      } else { return }
      guard !caret.isNull, !caret.isInfinite else { return }
      var ancestor = input.superview
      while let view = ancestor, !(view is UIScrollView && view !== content.textView) { ancestor = view.superview }
      guard let scroll = ancestor as? UIScrollView else { return }
      let line = content.inputFont.lineHeight
      let rect = input.convert(caret, to: scroll).insetBy(dx: 0, dy: -line)
      // The keyboard's frame in the scroll view, which may not inset its content for it.
      var visible = scroll.bounds.inset(by: scroll.adjustedContentInset)
      if let window = scroll.window, let keyboard = TextFieldKeyboard.shared.frame {
        let top = scroll.convert(window.convert(keyboard, from: nil), from: window).minY
        visible.size.height = min(visible.height, top - visible.minY)
      }
      var offset = scroll.contentOffset
      if rect.maxY > visible.maxY { offset.y += rect.maxY - visible.maxY }
      else if rect.minY < visible.minY { offset.y -= visible.minY - rect.minY }
      else { return }
      let maxOffset = max(scroll.contentSize.height + scroll.adjustedContentInset.bottom - scroll.bounds.height, -scroll.adjustedContentInset.top)
      offset.y = min(max(offset.y, -scroll.adjustedContentInset.top), max(maxOffset, offset.y))
      scroll.setContentOffset(offset, animated: true)
    }
  }

  /// The return key: submits, and hides the keyboard unless focus moves on to the next field.
  fileprivate func returnPressed() {
    let text = content.text
    report { try onSubmit?.callSync(text) }
    if returnKeyType != "next" { content.input.resignFirstResponder() }
  }

  var returnKeyType = "default" {
    didSet {
      let key: UIReturnKeyType = switch returnKeyType {
      case "done": .done
      case "next": .next
      case "go": .go
      case "search": .search
      case "send": .send
      default: .default
      }
      content.field.returnKeyType = key
      content.textView.returnKeyType = key
      content.input.reloadInputViews()
    }
  }

  func focus() throws -> Bool {
    content.input.becomeFirstResponder()
  }

  private var focusedOnce = false
  var autoFocus = false { didSet { focusWhenShown() } }

  /// Starts editing once, when the field is in a window, so the keyboard rises with a pushed
  /// screen or a sheet as it opens.
  private func focusWhenShown() {
    guard autoFocus, !focusedOnce else { return }
    if content.window == nil {
      content.onWindow = { [weak self] in self?.focusWhenShown() }
      return
    }
    focusedOnce = true
    content.onWindow = nil
    DispatchQueue.main.async { [weak self] in _ = self?.content.input.becomeFirstResponder() }
  }

  var fontSize = 0.0 { didSet { content.fontSize = CGFloat(fontSize); relayout() } }
  var fontWeight = "" {
    didSet {
      content.fontWeight = switch fontWeight {
      case "regular": .regular
      case "medium": .medium
      case "semibold": .semibold
      case "bold": .bold
      default: nil
      }
      relayout()
    }
  }

  var value = "" { didSet { if content.text != value { content.text = value; if content.multiline { relayout() } } } }
  var placeholder = "" { didSet { content.placeholder = placeholder } }
  var secure = false {
    didSet {
      content.field.isSecureTextEntry = secure
      applyContentType()
      applyMultiline()
    }
  }
  var disabled = false {
    didSet {
      content.field.isEnabled = !disabled
      content.textView.isEditable = !disabled
      content.alpha = disabled ? 0.5 : 1
    }
  }
  var keyboardType = "default" {
    didSet {
      let type: UIKeyboardType = switch keyboardType {
      case "email": .emailAddress
      case "number": .decimalPad
      case "phone": .phonePad
      case "url": .URL
      default: .default
      }
      content.field.keyboardType = type
      content.textView.keyboardType = type
    }
  }
  var tintColor = -1.0 {
    didSet {
      content.field.tintColor = themeTint(tintColor)
      content.textView.tintColor = themeTint(tintColor)
    }
  }
  var autoComplete = "" { didSet { applyContentType() } }
  var autoCapitalize = "" {
    didSet {
      let type: UITextAutocapitalizationType = switch autoCapitalize {
      case "none": .none
      case "words": .words
      case "characters": .allCharacters
      default: .sentences
      }
      content.field.autocapitalizationType = type
      content.textView.autocapitalizationType = type
    }
  }
  var autoCorrect = "" {
    didSet {
      let type: UITextAutocorrectionType = switch autoCorrect {
      case "on": .yes
      case "off": .no
      default: .default
      }
      content.field.autocorrectionType = type
      content.textView.autocorrectionType = type
    }
  }
  var clearButton = false { didSet { content.field.clearButtonMode = clearButton ? .whileEditing : .never } }
  var multiline = false { didSet { applyMultiline() } }

  /// A secure field is always the masked single-line field: the multiline text view would show the text.
  private func applyMultiline() {
    let wraps = multiline && !secure
    guard content.multiline != wraps else { return }
    content.multiline = wraps
    content.text = value
    relayout()
  }
  var maxLines = 0.0 { didSet { content.maxLines = Int(maxLines); relayout() } }
  var label = "" { didSet { content.label = label; relayout() } }
  var error = "" { didSet { content.error = error; relayout() } }
  var helper = "" { didSet { content.helper = helper; relayout() } }
  var borderless = false { didSet { content.borderless = borderless; relayout() } }
  var onChangeText: (any Callback<(String), Void>)?
  var onSubmit: (any Callback<(String), Void>)?

  /// The content type autofill and QuickType suggestions read; a secure field is a password.
  private func applyContentType() {
    let type: UITextContentType? = switch autoComplete {
    case "username": .username
    case "email": .emailAddress
    case "password": .password
    case "newPassword": .newPassword
    case "oneTimeCode": .oneTimeCode
    case "name": .name
    case "tel": .telephoneNumber
    case "off": nil
    default: secure ? .password : nil
    }
    content.field.textContentType = type
    content.textView.textContentType = type
    if autoComplete == "email" && keyboardType == "default" {
      content.field.keyboardType = .emailAddress
    }
  }
}

/// The field's delegate; UIKit needs an NSObject, which a hybrid object cannot be.
/// The keyboard's frame on screen, while it is shown.
final class TextFieldKeyboard {
  static let shared = TextFieldKeyboard()
  private(set) var frame: CGRect?

  private init() {
    NotificationCenter.default.addObserver(forName: UIResponder.keyboardWillChangeFrameNotification, object: nil, queue: .main) { [weak self] note in
      self?.frame = note.userInfo?[UIResponder.keyboardFrameEndUserInfoKey] as? CGRect
    }
    NotificationCenter.default.addObserver(forName: UIResponder.keyboardWillHideNotification, object: nil, queue: .main) { [weak self] _ in
      self?.frame = nil
    }
  }
}

private final class TextFieldDelegate: NSObject, UITextFieldDelegate, UITextViewDelegate {
  weak var owner: HybridControlTextField?

  func textFieldShouldReturn(_ textField: UITextField) -> Bool {
    owner?.returnPressed()
    return false
  }

  func textViewDidChange(_ textView: UITextView) {
    owner?.textViewChanged()
  }

  func textViewDidChangeSelection(_ textView: UITextView) {
    owner?.revealCaret()
  }
}

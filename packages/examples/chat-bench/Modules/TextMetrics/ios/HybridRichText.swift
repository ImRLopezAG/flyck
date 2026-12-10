internal import NitroModules
internal import NitroUIRenderer
internal import SafariServices
internal import UIKit

/// A label whose links take taps. Taps elsewhere pass through to the views behind it.
final class RichTextLabel: UILabel {
  private lazy var tap = UITapGestureRecognizer(target: self, action: #selector(tapped(_:)))

  override init(frame: CGRect) {
    super.init(frame: frame)
    numberOfLines = 0
    lineBreakMode = .byTruncatingTail
    isUserInteractionEnabled = true
    addGestureRecognizer(tap)
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) { fatalError("init(coder:) is not supported") }

  override func gestureRecognizerShouldBegin(_ gestureRecognizer: UIGestureRecognizer) -> Bool {
    guard gestureRecognizer === tap else { return super.gestureRecognizerShouldBegin(gestureRecognizer) }
    return link(at: gestureRecognizer.location(in: self)) != nil
  }

  @objc private func tapped(_ gesture: UITapGestureRecognizer) {
    guard let link = link(at: gesture.location(in: self)) else { return }
    open(link)
  }

  /// The link under a point, laid out as the label lays out its text.
  func link(at point: CGPoint) -> String? {
    guard let text = attributedText, text.length > 0 else { return nil }
    let storage = NSTextStorage(attributedString: text)
    let layout = NSLayoutManager()
    let container = NSTextContainer(size: bounds.size)
    container.lineFragmentPadding = 0
    container.maximumNumberOfLines = numberOfLines
    container.lineBreakMode = lineBreakMode
    layout.addTextContainer(container)
    storage.addLayoutManager(layout)
    let glyph = layout.glyphIndex(for: point, in: container)
    guard layout.boundingRect(forGlyphRange: NSRange(location: glyph, length: 1), in: container).contains(point) else {
      return nil
    }
    let index = layout.characterIndexForGlyph(at: glyph)
    return text.attribute(RichTextStyle.linkKey, at: index, effectiveRange: nil) as? String
  }

  /// Opens a link in the in-app browser, or in the system for other schemes.
  func open(_ link: String) {
    guard let url = URL(string: link) else { return }
    guard url.scheme == "https" || url.scheme == "http", let presenter = topController() else {
      UIApplication.shared.open(url)
      return
    }
    let browser = SFSafariViewController(url: url)
    browser.preferredControlTintColor = linkTint
    presenter.present(browser, animated: true)
  }

  var linkTint: UIColor?

  private func topController() -> UIViewController? {
    var controller = window?.rootViewController
    while let presented = controller?.presentedViewController, !presented.isBeingDismissed {
      controller = presented
    }
    return controller
  }

  // VoiceOver reads the text, and offers each link as an action.
  override var accessibilityCustomActions: [UIAccessibilityCustomAction]? {
    get {
      guard let text = attributedText else { return nil }
      var actions: [UIAccessibilityCustomAction] = []
      text.enumerateAttribute(RichTextStyle.linkKey, in: NSRange(location: 0, length: text.length)) { value, _, _ in
        guard let link = value as? String else { return }
        actions.append(UIAccessibilityCustomAction(name: "Open \(link)") { [weak self] _ in
          self?.open(link)
          return true
        })
      }
      return actions.isEmpty ? nil : actions
    }
    set {}
  }
}

final class HybridRichText: HybridRichTextSpec {
  typealias AllowedChildrenType = Never

  let view = RichTextLabel()
  let layoutNode = LayoutNode()
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []
  private var needsUpdate = true

  var runs: [RichRun] = [] { didSet { needsUpdate = true } }
  var fontSize = 17.0 { didSet { needsUpdate = true } }
  var color = 0x000000ff as Double { didSet { needsUpdate = true } }
  var linkColor = 0x007aff_ff as Double { didSet { needsUpdate = true } }
  var codeBackground = 0x0000_0014 as Double { didSet { needsUpdate = true } }

  func afterUpdate() throws {
    guard needsUpdate else { return }
    needsUpdate = false
    let link = UIColor(rgba: UInt32(linkColor))
    let palette = RichTextPalette(
      text: UIColor(rgba: UInt32(color)),
      link: link,
      codeBackground: UIColor(rgba: UInt32(codeBackground))
    )
    view.linkTint = link
    view.attributedText = RichTextStyle.attributed(runs, fontSize: fontSize, palette: palette)
  }
}

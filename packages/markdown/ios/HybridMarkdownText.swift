internal import NitroLayout
internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

final class HybridMarkdownText: HybridMarkdownTextSpec {
  typealias AllowedChildrenType = Never

  let view: UITextView
  let layoutNode: LayoutNode
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []
  private var dirty = true
  var runs: [MarkdownRun] = [] { didSet { dirty = true } }
  var heading = 0.0 { didSet { dirty = true } }

  override init() throws {
    let label = UITextView()
    view = label
    layoutNode = LayoutNode { width, widthMode, height, heightMode in
      let size = label.sizeThatFits(CGSize(
        width: widthMode == NLMeasureUndefined ? .greatestFiniteMagnitude : CGFloat(width),
        height: .greatestFiniteMagnitude
      ))
      return NLSize(
        width: HybridMarkdownText.fit(Float(ceil(size.width)), width, widthMode),
        height: HybridMarkdownText.fit(Float(ceil(size.height)), height, heightMode)
      )
    }
    try super.init()
    view.isEditable = false
    view.isSelectable = true
    view.isScrollEnabled = false
    view.backgroundColor = .clear
    view.textContainerInset = .zero
    view.textContainer.lineFragmentPadding = 0
    view.adjustsFontForContentSizeCategory = true
  }

  private static func fit(_ measured: Float, _ available: Float, _ mode: NLConstraintMode) -> Float {
    switch mode {
    case NLMeasureExactly: return available
    case NLMeasureAtMost: return min(measured, available)
    default: return measured
    }
  }

  func afterUpdate() throws {
    guard dirty else { return }
    dirty = false
    let result = NSMutableAttributedString(string: "")
    let size = CGFloat(heading > 0 ? max(17, 30 - 2 * heading) : 17)
    for run in runs {
      let weight: UIFont.Weight = run.bold || heading > 0 ? .bold : .regular
      var font = run.code
        ? UIFont.monospacedSystemFont(ofSize: size * 0.9, weight: weight)
        : UIFont.systemFont(ofSize: size, weight: weight)
      if run.italic, let descriptor = font.fontDescriptor.withSymbolicTraits(
        font.fontDescriptor.symbolicTraits.union(.traitItalic)
      ) {
        font = UIFont(descriptor: descriptor, size: font.pointSize)
      }
      var attrs: [NSAttributedString.Key: Any] = [
        .font: UIFontMetrics.default.scaledFont(for: font),
        .foregroundColor: UIColor.label,
      ]
      if run.code { attrs[.backgroundColor] = UIColor.secondarySystemFill }
      if run.strike { attrs[.strikethroughStyle] = NSUnderlineStyle.single.rawValue }
      if !run.link.isEmpty, let url = URL(string: run.link), let scheme = url.scheme?.lowercased(),
        ["https", "http"].contains(scheme), url.host != nil, url.user == nil {
        attrs[.link] = url
      }
      result.append(NSAttributedString(string: run.text, attributes: attrs))
    }
    view.attributedText = result
    if heading > 0 { view.accessibilityTraits.insert(.header) }
    else { view.accessibilityTraits.remove(.header) }
    layoutNode.markDirty()
  }
}

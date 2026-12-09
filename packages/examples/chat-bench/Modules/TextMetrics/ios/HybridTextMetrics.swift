internal import NitroModules
internal import UIKit

/// Measures text with a UILabel set up like NitroUIRenderer's `<Text>` (system font, no line
/// limit, tail truncation), so a height measured here is the height `<Text>` lays out.
final class HybridTextMetrics: HybridTextMetricsSpec {
  private let label: UILabel = {
    let label = UILabel()
    label.numberOfLines = 0
    label.lineBreakMode = .byTruncatingTail
    return label
  }()

  var windowWidth: Double {
    return onMain { Double(UIScreen.main.bounds.width) }
  }

  func heights(texts: [String], fontSize: Double, width: Double) throws -> [Double] {
    return onMain {
      let font = UIFont.systemFont(ofSize: fontSize, weight: .regular)
      let paragraph = NSMutableParagraphStyle()
      paragraph.alignment = .natural
      paragraph.lineBreakMode = .byTruncatingTail
      let attributes: [NSAttributedString.Key: Any] = [.font: font, .paragraphStyle: paragraph]
      label.font = font
      let fitting = CGSize(width: width, height: .greatestFiniteMagnitude)
      var heights: [Double] = []
      heights.reserveCapacity(texts.count)
      for text in texts {
        label.attributedText = NSAttributedString(string: text, attributes: attributes)
        heights.append(Double(label.sizeThatFits(fitting).height))
      }
      return heights
    }
  }

  /// UIKit objects belong to the main thread. NitroUI runs JavaScript there, so this rarely hops.
  private func onMain<T>(_ work: () -> T) -> T {
    if Thread.isMainThread { return work() }
    return DispatchQueue.main.sync(execute: work)
  }
}

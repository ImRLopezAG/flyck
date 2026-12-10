internal import Foundation
internal import NitroModules
internal import UIKit

/// Measures text with a UILabel set up like NitroUIRenderer's `<Text>` (system font, no line
/// limit, tail truncation), so a height measured here is the height `<Text>` lays out. Rich text
/// goes through `RichTextStyle`, which `HybridRichText` draws with, in the same kind of label.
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

  func richSizes(texts: [[RichRun]], fontSize: Double, width: Double) throws -> [TextSize] {
    return onMain {
      let fitting = CGSize(width: width, height: .greatestFiniteMagnitude)
      return texts.map { runs in
        // Colours don't change a size, so any will do.
        label.attributedText = RichTextStyle.attributed(runs, fontSize: fontSize, palette: .measuring)
        let size = label.sizeThatFits(fitting)
        return TextSize(width: Double(ceil(min(size.width, width))), height: Double(size.height))
      }
    }
  }

  func writeCacheFile(name: String, base64: String) throws -> String {
    guard !name.contains("/"), !name.hasPrefix(".") else {
      throw RuntimeError("A cache file's name can't contain a path: \(name)")
    }
    let folder = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
      .appendingPathComponent("shared", isDirectory: true)
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    let file = folder.appendingPathComponent(name)
    guard let data = Data(base64Encoded: base64) else { throw RuntimeError("The file's data is not base64.") }
    try data.write(to: file, options: .atomic)
    return file.path
  }

  /// UIKit objects belong to the main thread. NitroUI runs JavaScript there, so this rarely hops.
  private func onMain<T>(_ work: () -> T) -> T {
    if Thread.isMainThread { return work() }
    return DispatchQueue.main.sync(execute: work)
  }
}

/// The colours a rich text is drawn in.
struct RichTextPalette {
  var text: UIColor
  var link: UIColor
  var codeBackground: UIColor

  static let measuring = RichTextPalette(text: .black, link: .black, codeBackground: .clear)
}

/// Builds the attributed string of a rich text: the one place both measuring and drawing use.
enum RichTextStyle {
  /// The attribute that holds a link's target, read when the label is tapped.
  static let linkKey = NSAttributedString.Key("chatbench.link")

  static func attributed(_ runs: [RichRun], fontSize: Double, palette: RichTextPalette) -> NSAttributedString {
    let paragraph = NSMutableParagraphStyle()
    paragraph.alignment = .natural
    paragraph.lineBreakMode = .byTruncatingTail
    let result = NSMutableAttributedString()
    for run in runs {
      var attributes: [NSAttributedString.Key: Any] = [
        .font: font(for: run, size: fontSize),
        .foregroundColor: palette.text,
        .paragraphStyle: paragraph,
      ]
      if run.strike {
        attributes[.strikethroughStyle] = NSUnderlineStyle.single.rawValue
      }
      if run.code {
        attributes[.backgroundColor] = palette.codeBackground
      }
      if !run.link.isEmpty {
        attributes[.foregroundColor] = palette.link
        attributes[.underlineStyle] = NSUnderlineStyle.single.rawValue
        attributes[linkKey] = run.link
      }
      // Inline code sits on a chip: a thin space either side keeps the text off its edges.
      let text = run.code ? "\u{2009}\(run.text)\u{2009}" : run.text
      result.append(NSAttributedString(string: text, attributes: attributes))
    }
    return result
  }

  private static func font(for run: RichRun, size: Double) -> UIFont {
    if run.code {
      return UIFont.monospacedSystemFont(ofSize: size * 0.88, weight: run.bold ? .semibold : .regular)
    }
    let base = UIFont.systemFont(ofSize: size, weight: run.bold ? .semibold : .regular)
    guard run.italic, let descriptor = base.fontDescriptor.withSymbolicTraits(
      base.fontDescriptor.symbolicTraits.union(.traitItalic)
    ) else { return base }
    return UIFont(descriptor: descriptor, size: size)
  }
}

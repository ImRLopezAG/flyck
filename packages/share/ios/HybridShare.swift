internal import Foundation
internal import NitroModules
internal import UIKit

/// The message as a share item, carrying the title as the subject mail-like targets use.
private final class ShareText: NSObject, UIActivityItemSource {
  let text: String
  let subject: String?

  init(text: String, subject: String?) {
    self.text = text
    self.subject = subject
  }

  func activityViewControllerPlaceholderItem(_ activityViewController: UIActivityViewController) -> Any { text }

  func activityViewController(
    _ activityViewController: UIActivityViewController, itemForActivityType activityType: UIActivity.ActivityType?
  ) -> Any? { text }

  func activityViewController(
    _ activityViewController: UIActivityViewController, subjectForActivityType activityType: UIActivity.ActivityType?
  ) -> String { subject ?? "" }
}

/// `UIActivityViewController`: text, a URL and files in one sheet.
final class HybridShare: HybridShareSpec {
  private static let activityTypes: [String: UIActivity.ActivityType] = [
    "print": .print,
    "copyToPasteboard": .copyToPasteboard,
    "assignToContact": .assignToContact,
    "saveToCameraRoll": .saveToCameraRoll,
    "addToReadingList": .addToReadingList,
    "airDrop": .airDrop,
    "openInIBooks": .openInIBooks,
    "markupAsPDF": .markupAsPDF,
    "message": .message,
    "mail": .mail,
    "postToFacebook": .postToFacebook,
    "postToTwitter": .postToTwitter,
    "postToWeibo": .postToWeibo,
    "postToFlickr": .postToFlickr,
    "postToVimeo": .postToVimeo,
    "postToTencentWeibo": .postToTencentWeibo,
  ]

  /// A name from `UIActivity.ActivityType`'s cases, or else the raw identifier of another app's activity.
  private static func activityType(_ name: String) -> UIActivity.ActivityType {
    activityTypes[name] ?? UIActivity.ActivityType(rawValue: name)
  }

  private static func items(for request: NativeShareRequest) throws -> [Any] {
    var items: [Any] = []
    if let message = request.message, !message.isEmpty {
      items.append(ShareText(text: message, subject: request.title))
    }
    if let url = request.url {
      guard let parsed = URL(string: url) else { throw RuntimeError("The share URL \(url) is not a valid URL.") }
      items.append(parsed)
    }
    for file in request.files {
      let url = try Self.sharedFileURL(file)
      guard let url, url.isFileURL, FileManager.default.fileExists(atPath: url.path) else {
        throw RuntimeError("The file \(file) does not exist.")
      }
      items.append(url)
    }
    if items.isEmpty { throw RuntimeError("Nothing to share: pass a message, a URL or files.") }
    return items
  }

  func share(request: NativeShareRequest) throws -> any Promise<NativeShareResult> {
    .async {
      let items = try Self.items(for: request)
      return try await withCheckedThrowingContinuation { continuation in
        DispatchQueue.main.async {
          guard let top = topViewController() else {
            continuation.resume(throwing: RuntimeError("There is no screen to show the share sheet on."))
            return
          }
          let controller = UIActivityViewController(activityItems: items, applicationActivities: nil)
          controller.excludedActivityTypes = request.excludedActivities.map(Self.activityType)
          controller.completionWithItemsHandler = { activity, completed, _, _ in
            continuation.resume(returning: NativeShareResult(completed: completed, activity: activity?.rawValue))
          }
          // On iPad the sheet is a popover, which needs an anchor; the screen's centre has no arrow.
          if let popover = controller.popoverPresentationController {
            popover.sourceView = top.view
            popover.sourceRect = CGRect(x: top.view.bounds.midX, y: top.view.bounds.midY, width: 0, height: 0)
            popover.permittedArrowDirections = []
          }
          top.present(controller, animated: true)
        }
      }
    }
  }

  /// An absolute path or `file://` URL as given. A relative path is inside the app's Documents
  /// folder, as for transfers, and is refused when it resolves outside it, including through a
  /// symbolic link.
  static func sharedFileURL(_ file: String) throws -> URL? {
    if file.hasPrefix("file://") { return URL(string: file) }
    if file.hasPrefix("/") { return URL(fileURLWithPath: file) }
    let documents = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
      .standardizedFileURL.resolvingSymlinksInPath()
    let target = documents.appendingPathComponent(file).standardizedFileURL.resolvingSymlinksInPath()
    guard target.path.hasPrefix(documents.path + "/") else {
      throw RuntimeError("The file \(file) is outside the app's Documents folder.")
    }
    return target
  }
}

// search-indexing — begin
internal import CoreSpotlight
internal import Foundation
internal import NitroModules
internal import UniformTypeIdentifiers

/// What nitro-router's Spotlight entries share, and how a result's tap is read back.
enum SearchIndexKeys {
  /// Groups nitro-router's entries so `removeAll` deletes only them.
  static let domain = "dev.nitro-router.search"

  /// The app href of a Spotlight result's continuation, or nil for any other activity. The entry's
  /// identifier is its href, and only an app path is accepted: a result never opens a full URL.
  static func href(of activity: NSUserActivity) -> String? {
    guard activity.activityType == CSSearchableItemActionType,
      let identifier = activity.userInfo?[CSSearchableItemActivityIdentifier] as? String,
      identifier.hasPrefix("/"), !identifier.hasPrefix("//"), !identifier.hasPrefix("/\\")
    else { return nil }
    return identifier
  }
}

final class HybridSearchIndex: HybridSearchIndexSpec {
  private let index = CSSearchableIndex.default()

  func index(entries: [SearchEntry]) throws -> any Promise<Void> {
    let items = entries.map { entry -> CSSearchableItem in
      let attributes = CSSearchableItemAttributeSet(contentType: .content)
      attributes.title = entry.title
      attributes.contentDescription = entry.description
      attributes.keywords = entry.keywords
      if let thumbnail = entry.thumbnail {
        attributes.thumbnailURL = Self.fileURL(thumbnail)
      }
      let expiration = entry.expiresAt.map { Date(timeIntervalSince1970: $0 / 1000) } ?? .distantFuture
      let item = CSSearchableItem(uniqueIdentifier: entry.href, domainIdentifier: SearchIndexKeys.domain, attributeSet: attributes)
      item.expirationDate = expiration
      return item
    }
    return .async { [index] in
      try await Self.finish { handler in index.indexSearchableItems(items, completionHandler: handler) }
    }
  }

  func remove(hrefs: [String]) throws -> any Promise<Void> {
    .async { [index] in
      try await Self.finish { handler in index.deleteSearchableItems(withIdentifiers: hrefs, completionHandler: handler) }
    }
  }

  func removeAll() throws -> any Promise<Void> {
    .async { [index] in
      try await Self.finish { handler in
        index.deleteSearchableItems(withDomainIdentifiers: [SearchIndexKeys.domain], completionHandler: handler)
      }
    }
  }

  func openResult(href: String) throws {
    throw RuntimeError("openResult is Android only; a Spotlight result is opened by the system.")
  }

  func query(text: String, limit: Double) throws -> any Promise<[SearchEntry]> {
    .async {
      // Spotlight's query language: `*` is a wildcard, `c` ignores case, `d` ignores diacritics.
      let escaped = text.replacingOccurrences(of: "\\", with: "\\\\").replacingOccurrences(of: "\"", with: "\\\"")
      // An entry's words are its title, description and keywords, as Android's AppSearch matches them.
      let match = ["title", "contentDescription", "keywords", "textContent"]
        .map { "\($0) == \"*\(escaped)*\"cd" }
        .joined(separator: " || ")
      let query = CSSearchQuery(
        queryString: match,
        attributes: ["title", "contentDescription", "keywords", "thumbnailURL"]
      )
      let max = Int(limit)
      let now = Date()
      return try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<[SearchEntry], Error>) in
        let lock = NSLock()
        var found: [SearchEntry] = []
        query.foundItemsHandler = { items in
          lock.lock()
          defer { lock.unlock() }
          for item in items where item.domainIdentifier == SearchIndexKeys.domain && found.count < max {
            // The system drops an expired item on its own schedule; the query hides it at once.
            if let expiration = item.expirationDate, expiration <= now { continue }
            let attributes = item.attributeSet
            found.append(
              SearchEntry(
                href: item.uniqueIdentifier,
                title: attributes.title ?? "",
                description: attributes.contentDescription,
                keywords: attributes.keywords ?? [],
                thumbnail: attributes.thumbnailURL?.path,
                expiresAt: item.expirationDate.flatMap {
                  $0 == .distantFuture ? nil : $0.timeIntervalSince1970 * 1000
                }
              ))
          }
        }
        query.completionHandler = { error in
          lock.lock()
          defer { lock.unlock() }
          if let error, (error as NSError).code != CSSearchQueryError.cancelled.rawValue {
            continuation.resume(throwing: error)
          } else {
            continuation.resume(returning: found)
          }
        }
        query.start()
      }
    }
  }

  private static func fileURL(_ path: String) -> URL? {
    path.hasPrefix("file://") ? URL(string: path) : URL(fileURLWithPath: path)
  }

  /// Bridges a CoreSpotlight completion handler into async.
  private static func finish(_ call: (@escaping (Error?) -> Void) -> Void) async throws {
    try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Void, Error>) in
      call { error in
        if let error { continuation.resume(throwing: error) } else { continuation.resume() }
      }
    }
  }
}
// search-indexing — end

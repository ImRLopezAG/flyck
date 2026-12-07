internal import CoreSpotlight
internal import Foundation
public import Flyck
public import UIKit

/// Opens a Spotlight result for an entry this package indexed, by handing its href to flyck's
/// incoming-URL store.
public final class SearchIndexSceneSubscriber: FlyckSceneSubscriber {
  public init() {}

  /// The app href of a Spotlight result's continuation, or nil for any other activity. The entry's
  /// identifier is its href, and only an app path is accepted: a result never opens a full URL.
  static func href(of activity: NSUserActivity) -> String? {
    guard activity.activityType == CSSearchableItemActionType,
      let identifier = activity.userInfo?[CSSearchableItemActivityIdentifier] as? String,
      identifier.hasPrefix("/"), !identifier.hasPrefix("//"), !identifier.hasPrefix("/\\")
    else { return nil }
    return identifier
  }

  public func scene(_ scene: UIScene, continue userActivity: NSUserActivity, windowId: String) -> Bool {
    guard let href = Self.href(of: userActivity) else { return false }
    IncomingUrlStore.shared.receive(href, source: .search, windowId: windowId)
    return true
  }
}

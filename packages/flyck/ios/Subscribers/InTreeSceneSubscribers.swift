internal import CoreSpotlight
internal import Foundation
public import UIKit

// screen-security — begin
/// Lifts the app-switcher cover and secures windows opened since, when a scene becomes active.
public final class ScreenSecuritySceneSubscriber: FlyckSceneSubscriber {
  public init() {}

  public func sceneDidBecomeActive(_ scene: UIScene) {
    PrivacyShield.shared.uncoverScreen(scene)
    ScreenSecurityStore.shared.secureNewWindows()
  }
}
// screen-security — end

// biometric — begin
/// Covers the scene as it resigns active, before the system snapshots it for the app switcher.
public final class BiometricSceneSubscriber: FlyckSceneSubscriber {
  public init() {}

  public func sceneWillResignActive(_ scene: UIScene) {
    PrivacyShield.shared.cover(scene)
  }
}
// biometric — end

// search-indexing — begin
/// Opens a Spotlight result for an entry `@flyck/spotlight` indexed. It stays in flyck, beside the
/// incoming-URL store it hands the result to; without the package there are no results to open.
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
// search-indexing — end

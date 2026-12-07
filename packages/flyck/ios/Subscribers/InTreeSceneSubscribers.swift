internal import Foundation
public import UIKit

// screen-security — begin
/// Covers the scene as it resigns active, before the system snapshots it for the app switcher, and
/// lifts the cover and secures windows opened since when it becomes active again. It runs with or
/// without `@flyck/auth`: the lock only adds its reason through `PrivacyShield.setEnabled`.
public final class ScreenSecuritySceneSubscriber: FlyckSceneSubscriber {
  public init() {}

  public func sceneWillResignActive(_ scene: UIScene) {
    PrivacyShield.shared.cover(scene)
  }

  public func sceneDidBecomeActive(_ scene: UIScene) {
    PrivacyShield.shared.uncoverScreen(scene)
    ScreenSecurityStore.shared.secureNewWindows()
  }
}
// screen-security — end

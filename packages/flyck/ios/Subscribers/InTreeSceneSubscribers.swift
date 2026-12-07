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

public import Flyck
public import UIKit
// biometric — begin
/// Covers the scene as it resigns active, before the system snapshots it for the app switcher.
public final class BiometricSceneSubscriber: FlyckSceneSubscriber {
  public init() {}

  public func sceneWillResignActive(_ scene: UIScene) {
    PrivacyShield.shared.cover(scene)
  }
}
// biometric — end

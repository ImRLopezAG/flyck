import NitroUIApp
import Flyck
import NitroUIDev
import NitroUIRuntime
import UIKit
import Flyck

@main
final class AppDelegate: FlyckAppDelegate {
  override func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?
  ) -> Bool {
    nitroUIRegisterAppModules()
    registerDevLoader()
    return super.application(application, didFinishLaunchingWithOptions: launchOptions)
  }
}

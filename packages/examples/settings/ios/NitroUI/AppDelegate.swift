import NitroUIApp
import NitroRouter
import NitroUIDev
import NitroUIRuntime
import UIKit
import NitroRouter

@main
final class AppDelegate: NitroRouterAppDelegate {
  override func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?
  ) -> Bool {
    nitroUIRegisterAppModules()
    registerDevLoader()
    return super.application(application, didFinishLaunchingWithOptions: launchOptions)
  }
}

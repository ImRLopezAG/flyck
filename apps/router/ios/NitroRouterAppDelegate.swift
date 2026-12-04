internal import Foundation
public import NitroUIRuntime
public import UIKit
internal import UserNotifications

/// The app delegate of a nitro-router app: Nitro UI's, plus the APNs token callbacks and the
/// notification-center delegate, which is set before any JavaScript runs so a notification that
/// launched the app is not missed. Adopt it by making the app's `AppDelegate` subclass it.
open class NitroRouterAppDelegate: NitroUIAppDelegate {
  open override func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?
  ) -> Bool {
    UNUserNotificationCenter.current().delegate = NotificationCenterDelegate.shared
    return super.application(application, didFinishLaunchingWithOptions: launchOptions)
  }

  /// Nitro UI's delegate does not implement the next two, so there is no `super` to call.
  @objc open func application(
    _ application: UIApplication,
    didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data
  ) {
    PushTokenStore.shared.receive(deviceToken.map { String(format: "%02x", $0) }.joined())
  }

  @objc open func application(
    _ application: UIApplication,
    didFailToRegisterForRemoteNotificationsWithError error: Error
  ) {
    PushTokenStore.shared.fail(error)
  }
}

/// Shows notifications that arrive while the app is in the foreground. Taps are not routed yet.
final class NotificationCenterDelegate: NSObject, UNUserNotificationCenterDelegate {
  static let shared = NotificationCenterDelegate()

  func userNotificationCenter(
    _ center: UNUserNotificationCenter,
    willPresent notification: UNNotification,
    withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void
  ) {
    completionHandler([.banner, .list, .sound, .badge])
  }

  func userNotificationCenter(
    _ center: UNUserNotificationCenter,
    didReceive response: UNNotificationResponse,
    withCompletionHandler completionHandler: @escaping () -> Void
  ) {
    completionHandler()
  }
}

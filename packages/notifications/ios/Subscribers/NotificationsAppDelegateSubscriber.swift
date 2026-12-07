public import Flyck
internal import Foundation
internal import ObjectiveC
public import UIKit
internal import UserNotifications

/// Notifications at the app level: the notification-center delegate, set at launch before any
/// JavaScript runs so a notification that launched the app is not missed, the APNs token
/// callbacks, and silent pushes.
public final class NotificationsAppDelegateSubscriber: FlyckAppDelegateSubscriber {
  public init() {}

  public func applicationDidFinishLaunching(_ launchOptions: [AnyHashable: Any]?) {
    UNUserNotificationCenter.current().delegate = NotificationCenterDelegate.asDelegate
  }

  public func application(
    _ application: UIApplication,
    didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data
  ) {
    PushTokenStore.shared.receive(deviceToken.map { String(format: "%02x", $0) }.joined())
  }

  public func application(
    _ application: UIApplication,
    didFailToRegisterForRemoteNotificationsWithError error: Error
  ) {
    PushTokenStore.shared.fail(error)
  }

  // notifications-silent — begin
  /// A silent push (`content-available`): JavaScript runs its handler, then iOS suspends the app
  /// again. The app may be launched in the background for it, with no scene.
  public func application(
    _ application: UIApplication,
    didReceiveRemoteNotification userInfo: [AnyHashable: Any],
    fetchCompletionHandler completionHandler: @escaping (UIBackgroundFetchResult) -> Void
  ) -> Bool {
    SilentPushDispatcher.shared.receive(userInfo, completion: completionHandler)
    return true
  }
  // notifications-silent — end
}

/// Routes notification taps and actions, and asks JavaScript how to show notifications that arrive
/// in the foreground. A tap joins the launch URLs with `notification` as its source, so a tap that
/// launched the app waits for the router like any launch URL.
///
/// flyck builds with C++ interoperability, which imports the presentation options so that a
/// Swift `willPresent` never matches the protocol and iOS never calls it. The methods are therefore
/// exposed by their Objective-C selectors and the protocol is added at runtime.
final class NotificationCenterDelegate: NSObject {
  static let shared: NotificationCenterDelegate = {
    class_addProtocol(NotificationCenterDelegate.self, UNUserNotificationCenterDelegate.self)
    return NotificationCenterDelegate()
  }()

  /// This object as the notification center's delegate.
  static var asDelegate: any UNUserNotificationCenterDelegate {
    unsafeBitCast(shared, to: (any UNUserNotificationCenterDelegate).self)
  }

  @objc(userNotificationCenter:willPresentNotification:withCompletionHandler:)
  func willPresent(
    _ center: UNUserNotificationCenter,
    notification: UNNotification,
    completionHandler: @escaping (UNNotificationPresentationOptions) -> Void
  ) {
    ForegroundNotifications.shared.ask(notification, completion: completionHandler)
  }

  @objc(userNotificationCenter:didReceiveNotificationResponse:withCompletionHandler:)
  func didReceive(
    _ center: UNUserNotificationCenter,
    response: UNNotificationResponse,
    completionHandler: @escaping () -> Void
  ) {
    switch response.actionIdentifier {
    case UNNotificationDefaultActionIdentifier:
      if let url = NotificationPayload.url(of: response.notification.request.content) {
        IncomingUrlStore.shared.receive(url, source: .notification)
      }
    case UNNotificationDismissActionIdentifier:
      break
    default:
      NotificationResponses.shared.receive(response)
    }
    completionHandler()
  }
}

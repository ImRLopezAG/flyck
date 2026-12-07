internal import Foundation
public import NitroUIRuntime
public import UIKit

/// The app delegate of a flyck app: Nitro UI's, plus the events installed packages subscribe
/// to through `FlyckAppDelegateSubscriber`, listed in the app's generated `FlyckSubscribers.swift`.
/// Nitro UI runs the JavaScript in `didFinishLaunching`, before any scene connects, so the
/// subscribers' launch hooks run first, early ones such as crash reporting before the rest. A
/// background launch has no window; the router mounts its navigators only when a scene connects.
/// Adopt it by making the app's `AppDelegate` subclass it.
open class FlyckAppDelegate: NitroUIAppDelegate {
  /// Background work in Debug uses only a runtime the developer has started.
  public static var isDebugWithoutRuntime: Bool {
    #if DEBUG
    return NitroUIAppDelegate.devLoader != nil
    #else
    return false
    #endif
  }

  open override func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?
  ) -> Bool {
    FlyckSubscriberRegistry.launch(launchOptions)
    return super.application(application, didFinishLaunchingWithOptions: launchOptions)
  }

  /// Background transfers that finished while the app was not running, handed to the subscriber
  /// that owns the session. Subclasses that override this call `super`.
  open func application(
    _ application: UIApplication,
    handleEventsForBackgroundURLSession identifier: String,
    completionHandler: @escaping () -> Void
  ) {
    for subscriber in FlyckSubscriberRegistry.appDelegateSubscribers
    where subscriber.application(
      application, handleEventsForBackgroundURLSession: identifier, completionHandler: completionHandler)
    {
      return
    }
    completionHandler()
  }

  /// Nitro UI's delegate does not implement the next three, so there is no `super` to call.
  @objc open func application(
    _ application: UIApplication,
    didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data
  ) {
    for subscriber in FlyckSubscriberRegistry.appDelegateSubscribers {
      subscriber.application(application, didRegisterForRemoteNotificationsWithDeviceToken: deviceToken)
    }
  }

  @objc open func application(
    _ application: UIApplication,
    didFailToRegisterForRemoteNotificationsWithError error: Error
  ) {
    for subscriber in FlyckSubscriberRegistry.appDelegateSubscribers {
      subscriber.application(application, didFailToRegisterForRemoteNotificationsWithError: error)
    }
  }

  /// A silent push (`content-available`), handed to the first subscriber that takes it. The app
  /// may be launched in the background for it, with no scene.
  @objc(application:didReceiveRemoteNotification:fetchCompletionHandler:)
  open func application(
    _ application: UIApplication,
    didReceiveRemoteNotification userInfo: [AnyHashable: Any],
    fetchCompletionHandler completionHandler: @escaping (UIBackgroundFetchResult) -> Void
  ) {
    for subscriber in FlyckSubscriberRegistry.appDelegateSubscribers
    where subscriber.application(
      application, didReceiveRemoteNotification: userInfo, fetchCompletionHandler: completionHandler)
    {
      return
    }
    completionHandler(.noData)
  }
}

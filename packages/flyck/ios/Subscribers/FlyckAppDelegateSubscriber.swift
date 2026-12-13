#if canImport(UIKit)
public import Foundation
public import UIKit
#else
internal import Foundation
#endif

/// Hooks a package into the app delegate's events without the app changing `FlyckAppDelegate`.
/// A package declares its subscribers in its `flyck-module.json`, and `flyck setup` lists them in
/// the app's generated `FlyckSubscribers.swift`. Each subscriber is created once, on the main
/// thread, and every requirement has a default that does nothing.
public protocol FlyckAppDelegateSubscriber: AnyObject {
  /// Launch, before Nitro UI loads the JavaScript bundle and before any scene connects. Subscribers
  /// with `early` priority run first, so crash reporting covers the rest of start-up. Background
  /// task handlers are registered here: iOS accepts them only until launch finishes.
  func applicationDidFinishLaunching(_ launchOptions: [AnyHashable: Any]?)

  #if canImport(UIKit)
  /// Background URL session events for a session that finished while the app was not running.
  /// Returns whether this subscriber owns the session and will call `completionHandler`.
  func application(
    _ application: UIApplication,
    handleEventsForBackgroundURLSession identifier: String,
    completionHandler: @escaping () -> Void
  ) -> Bool

  func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data)

  func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error)

  /// A silent push. Returns whether this subscriber handles it and will call `completionHandler`.
  func application(
    _ application: UIApplication,
    didReceiveRemoteNotification userInfo: [AnyHashable: Any],
    fetchCompletionHandler completionHandler: @escaping (UIBackgroundFetchResult) -> Void
  ) -> Bool
  #endif
}

extension FlyckAppDelegateSubscriber {
  public func applicationDidFinishLaunching(_ launchOptions: [AnyHashable: Any]?) {}

  #if canImport(UIKit)
  public func application(
    _ application: UIApplication,
    handleEventsForBackgroundURLSession identifier: String,
    completionHandler: @escaping () -> Void
  ) -> Bool { false }

  public func application(
    _ application: UIApplication,
    didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data
  ) {}

  public func application(
    _ application: UIApplication,
    didFailToRegisterForRemoteNotificationsWithError error: Error
  ) {}

  public func application(
    _ application: UIApplication,
    didReceiveRemoteNotification userInfo: [AnyHashable: Any],
    fetchCompletionHandler completionHandler: @escaping (UIBackgroundFetchResult) -> Void
  ) -> Bool { false }
  #endif
}

/// What the app's generated `FlyckSubscribers` class provides: the subscribers of the installed
/// packages, early ones first.
public protocol FlyckSubscriberList: AnyObject {
  static var appDelegateSubscribers: [any FlyckAppDelegateSubscriber] { get }
  #if canImport(UIKit)
  static var sceneSubscribers: [any FlyckSceneSubscriber] { get }
  #endif
}

/// Finds the app's generated subscriber list by its Objective-C name, so the core delegates need
/// no reference to the app target. `flyck setup` always writes the class, even with empty lists, so
/// a missing class means setup never ran: start-up stops in every build rather than run without
/// the installed packages' hooks, such as the biometric cover over app-switcher snapshots.
public enum FlyckSubscriberRegistry {
  /// The Objective-C name `flyck setup` gives the generated class.
  public static let generatedClassName = "FlyckSubscribers"

  static let list: any FlyckSubscriberList.Type = {
    guard let list = NSClassFromString(generatedClassName) as? any FlyckSubscriberList.Type else {
      fatalError("[flyck] No \(generatedClassName) class in the app; run `flyck setup`.")
    }
    return list
  }()

  public static let appDelegateSubscribers: [any FlyckAppDelegateSubscriber] = list.appDelegateSubscribers

  #if canImport(UIKit)
  public static let sceneSubscribers: [any FlyckSceneSubscriber] = list.sceneSubscribers
  #endif

  /// Runs each app delegate subscriber's launch hook in list order.
  public static func launch(_ launchOptions: [AnyHashable: Any]?) {
    for subscriber in appDelegateSubscribers { subscriber.applicationDidFinishLaunching(launchOptions) }
  }
}

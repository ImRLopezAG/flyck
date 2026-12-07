public import UIKit
/// The keys flyck writes into shortcut and user activity user info.
public enum RouterActivityKeys {
  /// The `NSUserActivity` type a screen publishes; `setup` lists it under `NSUserActivityTypes`.
  public static let activityType = "dev.flyck.route"
  /// The `NSUserActivity` type `openWindow` hands a new scene; `setup` lists it too.
  public static let windowActivityType = "dev.flyck.window"
  /// The app href a shortcut or activity opens.
  public static let href = "href"

  public static func href(of shortcut: UIApplicationShortcutItem) -> String? {
    shortcut.userInfo?[href] as? String
  }

  public static func href(of activity: NSUserActivity) -> String? {
    activity.activityType == activityType ? activity.userInfo?[href] as? String : nil
  }

  public static func windowHref(of activity: NSUserActivity) -> String? {
    activity.activityType == windowActivityType ? activity.userInfo?[href] as? String : nil
  }
}

internal import Foundation
internal import NitroModules
internal import UIKit

/// The keys nitro-router writes into shortcut and user activity user info.
enum RouterActivityKeys {
  /// The `NSUserActivity` type a screen publishes; `setup` lists it under `NSUserActivityTypes`.
  static let activityType = "dev.nitro-router.route"
  /// The app href a shortcut or activity opens.
  static let href = "href"

  static func href(of shortcut: UIApplicationShortcutItem) -> String? {
    shortcut.userInfo?[href] as? String
  }

  static func href(of activity: NSUserActivity) -> String? {
    activity.activityType == activityType ? activity.userInfo?[href] as? String : nil
  }
}

final class HybridRouterActivity: HybridRouterActivitySpec {
  /// Each window's published activity, kept so it is not released while current.
  private static var activities: [String: NSUserActivity] = [:]

  func setShortcuts(shortcuts: [AppShortcut]) throws {
    let items = shortcuts.map { shortcut in
      UIApplicationShortcutItem(
        type: shortcut.id,
        localizedTitle: shortcut.title,
        localizedSubtitle: shortcut.subtitle,
        icon: shortcut.icon.map { UIApplicationShortcutIcon(systemImageName: $0) },
        userInfo: [RouterActivityKeys.href: shortcut.href as NSString]
      )
    }
    DispatchQueue.main.async { UIApplication.shared.shortcutItems = items }
  }

  func setUserActivity(windowId: String, options: UserActivityOptions?) throws {
    DispatchQueue.main.async {
      let scene = UIApplication.shared.connectedScenes.first { $0.session.persistentIdentifier == windowId }
      Self.activities[windowId]?.invalidate()
      Self.activities[windowId] = nil
      guard let options else {
        scene?.userActivity = nil
        return
      }
      let activity = NSUserActivity(activityType: RouterActivityKeys.activityType)
      activity.title = options.title
      activity.userInfo = [RouterActivityKeys.href: options.href]
      activity.requiredUserInfoKeys = [RouterActivityKeys.href]
      activity.isEligibleForHandoff = options.handoff
      activity.isEligibleForSearch = options.spotlight
      scene?.userActivity = activity
      activity.becomeCurrent()
      Self.activities[windowId] = activity
    }
  }
}

#if canImport(ActivityKit)
internal import ActivityKit
#endif
internal import Foundation
internal import NitroModules
internal import UIKit
internal import WidgetKit

/// The keys nitro-router writes into shortcut and user activity user info.
enum RouterActivityKeys {
  /// The `NSUserActivity` type a screen publishes; `setup` lists it under `NSUserActivityTypes`.
  static let activityType = "dev.nitro-router.route"
  /// The `NSUserActivity` type `openWindow` hands a new scene; `setup` lists it too.
  static let windowActivityType = "dev.nitro-router.window"
  /// The app href a shortcut or activity opens.
  static let href = "href"

  static func href(of shortcut: UIApplicationShortcutItem) -> String? {
    shortcut.userInfo?[href] as? String
  }

  static func href(of activity: NSUserActivity) -> String? {
    activity.activityType == activityType ? activity.userInfo?[href] as? String : nil
  }

  static func windowHref(of activity: NSUserActivity) -> String? {
    activity.activityType == windowActivityType ? activity.userInfo?[href] as? String : nil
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

  /// The App Group `setup` wrote into Info.plist, which the app shares with its widgets.
  private static var widgetDefaults: UserDefaults? {
    guard let group = Bundle.main.object(forInfoDictionaryKey: "NitroRouterAppGroup") as? String else { return nil }
    return UserDefaults(suiteName: group)
  }

  func setWidgetData(key: String, json: String) throws {
    guard let defaults = Self.widgetDefaults else {
      throw RuntimeError("setWidgetData needs the plugin's widgets.appGroup option; run nitro-router setup.")
    }
    defaults.set(json, forKey: key)
  }

  func reloadWidgets(kind: String?) throws {
    if let kind {
      WidgetCenter.shared.reloadTimelines(ofKind: kind)
    } else {
      WidgetCenter.shared.reloadAllTimelines()
    }
  }

  func startLiveActivity(name: String, stateJson: String, url: String?) throws -> String {
    guard #available(iOS 16.2, *) else {
      throw RuntimeError("Live Activities need iOS 16.2 or later.")
    }
    let state = NitroRouterActivityAttributes.ContentState(json: stateJson, url: url)
    let activity = try Activity.request(
      attributes: NitroRouterActivityAttributes(name: name),
      content: ActivityContent(state: state, staleDate: nil)
    )
    return activity.id
  }

  func updateLiveActivity(id: String, stateJson: String) throws {
    guard #available(iOS 16.2, *), let activity = Self.activity(id) else { return }
    let state = NitroRouterActivityAttributes.ContentState(json: stateJson, url: activity.content.state.url)
    Task { await activity.update(ActivityContent(state: state, staleDate: nil)) }
  }

  func endLiveActivity(id: String) throws {
    guard #available(iOS 16.2, *), let activity = Self.activity(id) else { return }
    Task { await activity.end(nil, dismissalPolicy: .immediate) }
  }

  @available(iOS 16.2, *)
  private static func activity(_ id: String) -> Activity<NitroRouterActivityAttributes>? {
    Activity<NitroRouterActivityAttributes>.activities.first { $0.id == id }
  }
}

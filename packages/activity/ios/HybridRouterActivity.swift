internal import Flyck
#if canImport(ActivityKit)
internal import ActivityKit
#endif
internal import Foundation
internal import NitroModules
internal import UIKit
internal import WidgetKit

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
    guard let group = Bundle.main.object(forInfoDictionaryKey: "FlyckAppGroup") as? String else { return nil }
    return UserDefaults(suiteName: group)
  }

  func setWidgetData(key: String, json: String) throws {
    guard let defaults = Self.widgetDefaults else {
      throw RuntimeError("setWidgetData needs the plugin's widgets.appGroup option; run flyck setup.")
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
    let state = FlyckActivityAttributes.ContentState(json: stateJson, url: url)
    let activity = try Activity.request(
      attributes: FlyckActivityAttributes(name: name),
      content: ActivityContent(state: state, staleDate: nil)
    )
    return activity.id
  }

  func updateLiveActivity(id: String, stateJson: String) throws {
    guard #available(iOS 16.2, *), let activity = Self.activity(id) else { return }
    let state = FlyckActivityAttributes.ContentState(json: stateJson, url: activity.content.state.url)
    Self.enqueue(id) { await activity.update(ActivityContent(state: state, staleDate: nil)) }
  }

  func endLiveActivity(id: String) throws {
    guard #available(iOS 16.2, *), let activity = Self.activity(id) else { return }
    Self.enqueue(id, ending: true) { await activity.end(nil, dismissalPolicy: .immediate) }
  }

  private static let queueLock = NSLock()
  /// The latest queued work per activity. Unstructured tasks may run in any order, so each one
  /// waits for the one before it: a rapid update then end must not end before it updates.
  private static var queues: [String: Task<Void, Never>] = [:]

  private static func enqueue(_ id: String, ending: Bool = false, _ work: @escaping @Sendable () async -> Void) {
    queueLock.lock()
    defer { queueLock.unlock() }
    let previous = queues[id]
    let task = Task {
      await previous?.value
      await work()
    }
    queues[id] = task
    if ending { Task { await task.value; forget(id, task) } }
  }

  /// Drops an ended activity's queue, unless work was queued after the end.
  private static func forget(_ id: String, _ task: Task<Void, Never>) {
    queueLock.lock()
    defer { queueLock.unlock() }
    if queues[id] == task { queues.removeValue(forKey: id) }
  }

  @available(iOS 16.2, *)
  private static func activity(_ id: String) -> Activity<FlyckActivityAttributes>? {
    Activity<FlyckActivityAttributes>.activities.first { $0.id == id }
  }
}

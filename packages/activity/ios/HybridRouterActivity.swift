internal import Flyck
#if canImport(ActivityKit)
internal import ActivityKit
#endif
internal import Foundation
internal import NitroModules
internal import UIKit
internal import UserNotifications
internal import WidgetKit

final class HybridRouterActivity: HybridRouterActivitySpec {
  /// Removes this runtime's listeners from the shared stores when the runtime releases this object.
  private let runtimeListeners = RuntimeListeners()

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

  func getWidgetData(key: String) throws -> String? {
    Self.widgetDefaults?.string(forKey: key)
  }

  /// The kinds of the app's widgets WidgetKit reports on a home screen.
  func installedWidgetKinds() throws -> any Promise<[String]> {
    let promise: any Promise<[String]> = .pending()
    WidgetCenter.shared.getCurrentConfigurations { result in
      switch result {
      case .success(let infos): promise.resolve(result: Array(Set(infos.map(\.kind))))
      case .failure(let error): promise.reject(error: error)
      }
    }
    return promise
  }

  func reloadWidgets(kind: String?) throws {
    if let kind {
      WidgetCenter.shared.reloadTimelines(ofKind: kind)
    } else {
      WidgetCenter.shared.reloadAllTimelines()
    }
  }

  func startLiveActivity(
    name: String,
    stateJson: String,
    fields: LiveActivityFields,
    url: String?,
    presentation: LivePresentation
  ) throws -> String {
    if presentation == .notification {
      return LiveNotifications.shared.start(name: name, fields: fields, url: url)
    }
    guard #available(iOS 16.2, *) else {
      throw RuntimeError("Live Activities need iOS 16.2 or later.")
    }
    let activity = try Activity.request(
      attributes: FlyckActivityAttributes(name: name),
      content: ActivityContent(state: Self.contentState(stateJson, fields, url: url), staleDate: nil)
    )
    LiveSurfaces.shared.observe(activity)
    return activity.id
  }

  func updateLiveActivity(id: String, stateJson: String, fields: LiveActivityFields) throws {
    if LiveNotifications.owns(id) {
      return LiveNotifications.shared.update(id: id, fields: fields)
    }
    guard #available(iOS 16.2, *), let activity = Self.activity(id) else { return }
    let state = Self.contentState(stateJson, fields, url: activity.content.state.url)
    Self.enqueue(id) { await activity.update(ActivityContent(state: state, staleDate: nil)) }
  }

  func endLiveActivity(id: String) throws {
    if LiveNotifications.owns(id) {
      return LiveNotifications.shared.end(id: id)
    }
    guard #available(iOS 16.2, *), let activity = Self.activity(id) else { return }
    Self.enqueue(id, ending: true) { await activity.end(nil, dismissalPolicy: .immediate) }
  }

  /// A Live Activity is `island` while it runs and Live Activities are allowed; once it ends, is
  /// dismissed, or the person declines the first-run prompt, it is `none`.
  func liveActivitySurface(id: String) throws -> LiveSurface {
    if LiveNotifications.owns(id) { return LiveNotifications.shared.surface(id: id) }
    guard #available(iOS 16.2, *), let activity = Self.activity(id) else { return LiveSurface.none }
    return LiveSurfaces.surface(of: activity)
  }

  func addLiveActivityListener(listener: any Callback<(String, LiveSurface), Void>) throws -> LiveActivitySubscription {
    let key = LiveSurfaces.shared.add { id, surface in listener.callAndForget(id, surface) }
    // Also removed when the runtime that made this object closes, so a reload leaves no listener behind.
    let dispose = runtimeListeners.add { LiveSurfaces.shared.remove(key) }
    return LiveActivitySubscription(remove: .native { dispose() })
  }

  func canPromoteLiveActivities() throws -> Bool {
    guard #available(iOS 16.2, *) else { return false }
    return ActivityAuthorizationInfo().areActivitiesEnabled
  }

  /// The app's page in Settings, which holds its Live Activities switch.
  func openLiveActivitySettings() throws {
    DispatchQueue.main.async {
      guard let url = URL(string: UIApplication.openSettingsURLString) else { return }
      UIApplication.shared.open(url)
    }
  }

  @available(iOS 16.2, *)
  private static func contentState(_ json: String, _ fields: LiveActivityFields, url: String?) -> FlyckActivityAttributes
    .ContentState
  {
    FlyckActivityAttributes.ContentState(
      json: json,
      url: url,
      title: fields.title,
      text: fields.text,
      short: fields.shortText,
      progress: fields.progress,
      endsAt: fields.endsAt.map { Date(timeIntervalSince1970: $0 / 1000) },
      icon: fields.icon
    )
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

/// Each running activity's surface, and the listeners told when one changes.
final class LiveSurfaces: @unchecked Sendable {
  static let shared = LiveSurfaces()

  private let lock = NSLock()
  private var listeners: [UUID: (String, LiveSurface) -> Void] = [:]
  private var reported: [String: LiveSurface] = [:]
  private var watchingEnablement = false

  func add(_ listener: @escaping (String, LiveSurface) -> Void) -> UUID {
    let key = UUID()
    lock.lock()
    listeners[key] = listener
    lock.unlock()
    return key
  }

  func remove(_ key: UUID) {
    lock.lock()
    listeners.removeValue(forKey: key)
    lock.unlock()
  }

  /// Tells the listeners when `surface` differs from the one last told for `id`.
  func report(_ id: String, _ surface: LiveSurface) {
    lock.lock()
    guard reported[id] != surface else {
      lock.unlock()
      return
    }
    if surface == LiveSurface.none { reported.removeValue(forKey: id) } else { reported[id] = surface }
    let receivers = Array(listeners.values)
    lock.unlock()
    for receive in receivers { receive(id, surface) }
  }

  @available(iOS 16.2, *)
  static func surface(of activity: Activity<FlyckActivityAttributes>) -> LiveSurface {
    surface(of: activity.activityState, enabled: ActivityAuthorizationInfo().areActivitiesEnabled)
  }

  @available(iOS 16.2, *)
  static func surface(of state: ActivityState, enabled: Bool) -> LiveSurface {
    switch state {
    case .active, .stale: enabled ? .island : LiveSurface.none
    default: LiveSurface.none
    }
  }

  /// Follows the activity's state, and the app's Live Activities switch, which the first-run
  /// prompt sets after `Activity.request` has already returned.
  @available(iOS 16.2, *)
  func observe(_ activity: Activity<FlyckActivityAttributes>) {
    let id = activity.id
    report(id, Self.surface(of: activity))
    Task {
      for await state in activity.activityStateUpdates {
        report(id, Self.surface(of: state, enabled: ActivityAuthorizationInfo().areActivitiesEnabled))
        if state == .ended || state == .dismissed { break }
      }
    }
    lock.lock()
    let start = !watchingEnablement
    watchingEnablement = true
    lock.unlock()
    guard start else { return }
    Task {
      for await enabled in ActivityAuthorizationInfo().activityEnablementUpdates {
        for running in Activity<FlyckActivityAttributes>.activities {
          report(running.id, Self.surface(of: running.activityState, enabled: enabled))
        }
      }
    }
  }
}

/// The `notification` presentation on iOS: an ordinary local notification, since a Live Activity
/// always takes the Dynamic Island when there is one. Its id carries a prefix, so `end` still
/// removes it after the app restarts; `update` changes only notifications this process started.
final class LiveNotifications: @unchecked Sendable {
  static let shared = LiveNotifications()
  private static let prefix = "flyck.live-notification."

  private let lock = NSLock()
  private var names: [String: String] = [:]
  private var urls: [String: String] = [:]
  private var surfaces: [String: LiveSurface] = [:]

  static func owns(_ id: String) -> Bool { id.hasPrefix(prefix) }

  func start(name: String, fields: LiveActivityFields, url: String?) -> String {
    let id = Self.prefix + UUID().uuidString
    lock.lock()
    names[id] = name
    urls[id] = url
    surfaces[id] = .notification
    lock.unlock()
    LiveSurfaces.shared.report(id, .notification)
    post(id: id, fields: fields, quiet: false)
    return id
  }

  func update(id: String, fields: LiveActivityFields) {
    lock.lock()
    let live = surfaces[id] != nil
    lock.unlock()
    guard live else { return }
    post(id: id, fields: fields, quiet: true)
  }

  func end(id: String) {
    lock.lock()
    names.removeValue(forKey: id)
    urls.removeValue(forKey: id)
    surfaces.removeValue(forKey: id)
    lock.unlock()
    UNUserNotificationCenter.current().removeDeliveredNotifications(withIdentifiers: [id])
    UNUserNotificationCenter.current().removePendingNotificationRequests(withIdentifiers: [id])
    LiveSurfaces.shared.report(id, LiveSurface.none)
  }

  /// `notification` until the system refuses it or the person clears it from Notification Center.
  func surface(id: String) -> LiveSurface {
    lock.lock()
    let current = surfaces[id] ?? LiveSurface.none
    lock.unlock()
    guard current != LiveSurface.none else { return current }
    UNUserNotificationCenter.current().getDeliveredNotifications { delivered in
      if !delivered.contains(where: { $0.request.identifier == id }) { self.mark(id, LiveSurface.none) }
    }
    return current
  }

  private func mark(_ id: String, _ surface: LiveSurface) {
    lock.lock()
    let known = surfaces[id] != nil
    if known { surfaces[id] = surface }
    lock.unlock()
    if known { LiveSurfaces.shared.report(id, surface) }
  }

  /// Re-adding a request with the same identifier replaces the delivered notification; updates
  /// are passive, so they don't alert again.
  private func post(id: String, fields: LiveActivityFields, quiet: Bool) {
    lock.lock()
    let name = names[id] ?? ""
    let url = urls[id]
    lock.unlock()
    let content = UNMutableNotificationContent()
    content.title = fields.title ?? name
    content.body = fields.text ?? ""
    if let url { content.userInfo["url"] = url }
    content.threadIdentifier = id
    content.interruptionLevel = quiet ? .passive : .active
    let center = UNUserNotificationCenter.current()
    center.getNotificationSettings { settings in
      let allowed = [.authorized, .provisional, .ephemeral].contains(settings.authorizationStatus)
      guard allowed else { return self.mark(id, LiveSurface.none) }
      center.add(UNNotificationRequest(identifier: id, content: content, trigger: nil)) { error in
        if error != nil { self.mark(id, LiveSurface.none) }
      }
    }
  }
}

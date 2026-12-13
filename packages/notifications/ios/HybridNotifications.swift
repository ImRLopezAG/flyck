internal import Flyck
internal import Foundation
internal import NitroModules
internal import NitroUIRenderer
internal import UIKit
internal import UserNotifications

/// The device's APNs token, which `FlyckAppDelegate` reports. Listeners hear each token that
/// differs from the last one the app saw, across launches too.
final class PushTokenStore {
  static let shared = PushTokenStore()
  private static let savedKey = "FlyckPushToken"

  private let lock = NSLock()
  private var token: String?
  private var waiters: [CheckedContinuation<String, Error>] = []
  private var listeners: [UUID: (String) -> Void] = [:]

  func receive(_ token: String) {
    lock.lock()
    self.token = token
    let waiting = waiters
    waiters = []
    let previous = UserDefaults.standard.string(forKey: Self.savedKey)
    let current = previous == token ? [] : Array(listeners.values)
    lock.unlock()
    UserDefaults.standard.set(token, forKey: Self.savedKey)
    // Listeners first: `onTokenChange` also asks for the current token and replays it unless a
    // listener already heard one. Each listener call runs synchronously in JavaScript, so it lands
    // before the waiting promise resolves, and a changed token is not delivered twice.
    for listener in current { listener(token) }
    for waiter in waiting { waiter.resume(returning: token) }
  }

  func fail(_ error: Error) {
    lock.lock()
    let waiting = waiters
    waiters = []
    lock.unlock()
    for waiter in waiting { waiter.resume(throwing: error) }
  }

  /// The current token, registering for one when there is none yet.
  func current() async throws -> String {
    guard await MainActor.run(body: { UIApplication.shared.delegate is FlyckAppDelegate }) else {
      throw RuntimeError("Push tokens need the app delegate to subclass FlyckAppDelegate; run flyck setup.")
    }
    return try await withCheckedThrowingContinuation { continuation in
      lock.lock()
      if let token {
        lock.unlock()
        continuation.resume(returning: token)
        return
      }
      waiters.append(continuation)
      lock.unlock()
      DispatchQueue.main.async { UIApplication.shared.registerForRemoteNotifications() }
    }
  }

  func add(_ listener: @escaping (String) -> Void) -> UUID {
    let id = UUID()
    lock.lock()
    listeners[id] = listener
    lock.unlock()
    return id
  }

  func remove(_ id: UUID) {
    lock.lock()
    listeners.removeValue(forKey: id)
    lock.unlock()
  }
}

final class HybridNotifications: HybridNotificationsSpec {
  /// Removes this runtime's listeners from the shared stores when the runtime releases this object.
  private let runtimeListeners = RuntimeListeners()

  /// Whether `setup` wrote `ios.provisional: true` into Info.plist.
  private static var provisional: Bool {
    let options = Bundle.main.object(forInfoDictionaryKey: "FlyckNotifications") as? [String: Any]
    return options?["provisional"] as? Bool ?? false
  }

  func requestPermission() throws -> any Promise<NotificationPermission> {
    .async {
      let permission: NotificationPermission =
        switch try await PermissionRequests.notifications(provisional: Self.provisional) {
        case .authorized, .ephemeral: .granted
        case .provisional: .provisional
        default: .denied
        }
      return permission
    }
  }

  func getPushToken() throws -> any Promise<PushToken> {
    .async { PushToken(type: .apns, token: try await PushTokenStore.shared.current()) }
  }

  func addTokenListener(listener: any Callback<(PushToken), Void>) throws -> PushTokenSubscription {
    let id = PushTokenStore.shared.add { token in
      do {
        try listener.callSync(PushToken(type: .apns, token: token))
      } catch {
        UIErrorHandler.report(error)
      }
    }
    // Also removed when the runtime that made this object closes, so a reload leaves no listener behind.
    let dispose = runtimeListeners.add { PushTokenStore.shared.remove(id) }
    return PushTokenSubscription(remove: .native { dispose() })
  }

  func schedule(request: NativeNotificationRequest) throws -> any Promise<Void> {
    let content = UNMutableNotificationContent()
    content.title = request.title
    if let body = request.body { content.body = body }
    if let badge = request.badge { content.badge = NSNumber(value: Int(badge)) }
    content.sound = .default
    if let url = request.url { content.userInfo = ["url": url] }
    // react-notifications — begin
    // A custom view: the Notification Content Extension `flyck setup` adds draws it from userInfo
    // when the notification is long-pressed. Its category names the notification's file.
    let viewCategory = request.view != nil ? request.kind.map { "flyck.view.\($0)" } : nil
    if let view = request.view { content.userInfo["flyck.view"] = view }
    // react-notifications — end
    let trigger = try Self.trigger(of: request)
    let actions = request.actions
    let id = request.id
    let conversation = request.conversation
    return .async {
      let center = UNUserNotificationCenter.current()
      // react-notifications — begin
      if let viewCategory {
        content.categoryIdentifier = await Self.register(actions, as: viewCategory)
      } else if !actions.isEmpty {
        content.categoryIdentifier = try await Self.register(actions)
      }
      // react-notifications — end
      if let conversation {
        try await ConversationNotifications.add(conversation, id: id, base: content, trigger: trigger)
        return
      }
      try await center.add(UNNotificationRequest(identifier: id, content: content, trigger: trigger))
    }
  }

  func cancel(id: String) throws {
    ConversationNotifications.cancel(id)
  }

  func clearConversation(id: String) throws {
    ConversationNotifications.clear(id)
  }

  /// iOS opened the app for the reply and lists no outgoing messages, so there is nothing to update.
  func finishReply(notificationId: String, text: String?) throws {}

  func setBadge(count: Double) throws -> any Promise<Void> {
    .async { try await UNUserNotificationCenter.current().setBadgeCount(Int(count)) }
  }

  // notifications-routing — begin
  func addForegroundListener(listener: any Callback<(NativeForegroundNotification), Void>) throws -> PushTokenSubscription {
    let id = ForegroundNotifications.shared.add { notification in
      do {
        try listener.callSync(notification)
      } catch {
        UIErrorHandler.report(error)
      }
    }
    // Also removed when the runtime that made this object closes, so a reload leaves no listener behind.
    let dispose = runtimeListeners.add { ForegroundNotifications.shared.remove(id) }
    return PushTokenSubscription(remove: .native { dispose() })
  }

  func presentForeground(requestId: String, presentation: String) throws {
    ForegroundNotifications.shared.answer(requestId, presentation: presentation)
  }

  func addResponseListener(listener: any Callback<(NativeNotificationResponse), Void>) throws -> PushTokenSubscription {
    let id = NotificationResponses.shared.add { response in
      do {
        try listener.callSync(response)
      } catch {
        UIErrorHandler.report(error)
      }
    }
    // Also removed when the runtime that made this object closes, so a reload leaves no listener behind.
    let dispose = runtimeListeners.add { NotificationResponses.shared.remove(id) }
    return PushTokenSubscription(remove: .native { dispose() })
  }
  // notifications-routing — end

  // notifications-silent — begin
  func setSilentHandler(
    onPush: any Callback<(String, String), Void>,
    onExpire: any Callback<(String), Void>
  ) throws {
    SilentPushDispatcher.shared.setHandler(
      onPush: { pushId, data in Self.call { try onPush.callSync(pushId, data) } },
      onExpire: { pushId in Self.call { try onExpire.callSync(pushId) } }
    )
  }

  func completeSilent(pushId: String, success: Bool) throws {
    SilentPushDispatcher.shared.complete(pushId, success: success)
  }

  private static func call(_ body: () throws -> Void) {
    do { try body() } catch { UIErrorHandler.report(error) }
  }
  // notifications-silent — end

  private static func trigger(of request: NativeNotificationRequest) throws -> UNNotificationTrigger? {
    if let seconds = request.seconds {
      return UNTimeIntervalNotificationTrigger(timeInterval: max(seconds, 1), repeats: false)
    }
    if let at = request.at {
      let date = Date(timeIntervalSince1970: at / 1000)
      let parts = Calendar.current.dateComponents([.year, .month, .day, .hour, .minute, .second], from: date)
      return UNCalendarNotificationTrigger(dateMatching: parts, repeats: false)
    }
    if let hour = request.dailyHour {
      var parts = DateComponents()
      parts.hour = Int(hour)
      parts.minute = Int(request.dailyMinute ?? 0)
      return UNCalendarNotificationTrigger(dateMatching: parts, repeats: true)
    }
    return nil
  }

  // react-notifications — begin
  /// Registers the category `identifier` of a notification with a custom view, holding `actions`.
  /// The content extension's categories are fixed at build time, so the actions are replaced:
  /// the latest notification of a file sets them.
  private static func register(_ actions: [NativeNotificationAction], as identifier: String) async -> String {
    let center = UNUserNotificationCenter.current()
    var categories = await center.notificationCategories()
    let buttons = Self.buttons(actions)
    if let existing = categories.first(where: { $0.identifier == identifier }),
      existing.actions.map(\.identifier) == buttons.map(\.identifier)
    {
      return identifier
    }
    categories = categories.filter { $0.identifier != identifier }
    categories.insert(UNNotificationCategory(identifier: identifier, actions: buttons, intentIdentifiers: []))
    center.setNotificationCategories(categories)
    return identifier
  }

  private static func buttons(_ actions: [NativeNotificationAction]) -> [UNNotificationAction] {
    actions.map { action in
      if action.textInput {
        return UNTextInputNotificationAction(
          identifier: action.id,
          title: action.title,
          options: [.foreground],
          textInputButtonTitle: action.buttonTitle ?? "Send",
          textInputPlaceholder: action.placeholder ?? ""
        )
      }
      return UNNotificationAction(identifier: action.id, title: action.title, options: [.foreground])
    }
  }
  // react-notifications — end

  /// Registers a category holding `actions`, named after them, beside the app's other categories.
  private static func register(_ actions: [NativeNotificationAction]) async throws -> String {
    let identifier =
      "flyck."
      + actions.map { "\($0.id):\($0.textInput ? "input" : "button")" }.joined(separator: ",")
    let buttons: [UNNotificationAction] = actions.map { action in
      if action.textInput {
        // Opens the app, as on Android, so the reply reaches the router's `onAction`.
        return UNTextInputNotificationAction(
          identifier: action.id,
          title: action.title,
          options: [.foreground],
          textInputButtonTitle: action.buttonTitle ?? "Send",
          textInputPlaceholder: action.placeholder ?? ""
        )
      }
      return UNNotificationAction(identifier: action.id, title: action.title, options: [.foreground])
    }
    let center = UNUserNotificationCenter.current()
    var categories = await center.notificationCategories()
    if !categories.contains(where: { $0.identifier == identifier }) {
      categories.insert(UNNotificationCategory(identifier: identifier, actions: buttons, intentIdentifiers: []))
      center.setNotificationCategories(categories)
    }
    return identifier
  }
}

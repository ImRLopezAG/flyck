internal import Flyck
internal import Foundation
internal import UserNotifications

/// The parts of a notification's payload JavaScript reads: the URL a tap opens and the custom data.
enum NotificationPayload {
  static func url(of content: UNNotificationContent) -> String? {
    content.userInfo["url"] as? String
  }

  /// The payload's keys other than `aps`, `url` and a notification view's `flyck.view`, as a JSON object; `{}` when they are not JSON.
  static func data(of content: UNNotificationContent) -> String {
    var custom: [String: Any] = [:]
    for (key, value) in content.userInfo {
      guard let key = key as? String, key != "aps", key != "url", key != "conversationId", key != "flyck.view"
      else { continue }
      custom[key] = value
    }
    guard JSONSerialization.isValidJSONObject(custom),
      let json = try? JSONSerialization.data(withJSONObject: custom),
      let text = String(data: json, encoding: .utf8)
    else { return "{}" }
    return text
  }
}

/// Notifications arriving while the app is in the foreground. With a JavaScript listener, each is
/// held until JavaScript answers how to show it, or shown as a banner after a short wait; without
/// one it shows as a banner straight away.
final class ForegroundNotifications {
  static let shared = ForegroundNotifications()
  static let banner: UNNotificationPresentationOptions = [.banner, .list, .sound, .badge]
  /// How long a notification waits for JavaScript's answer before it shows as a banner.
  private static let answerTimeout: TimeInterval = 2

  private let lock = NSLock()
  private var listeners: [UUID: (NativeForegroundNotification) -> Void] = [:]
  private var pending: [String: (UNNotificationPresentationOptions) -> Void] = [:]

  func ask(_ notification: UNNotification, completion: @escaping (UNNotificationPresentationOptions) -> Void) {
    let requestId = UUID().uuidString
    lock.lock()
    let current = Array(listeners.values)
    if current.isEmpty {
      lock.unlock()
      return completion(Self.banner)
    }
    pending[requestId] = completion
    lock.unlock()
    let content = notification.request.content
    let event = NativeForegroundNotification(
      requestId: requestId,
      notificationId: ConversationNotifications.notificationId(of: notification.request.identifier),
      title: content.title.isEmpty ? nil : content.title,
      body: content.body.isEmpty ? nil : content.body,
      url: NotificationPayload.url(of: content),
      data: NotificationPayload.data(of: content),
      conversationId: ConversationNotifications.conversationId(of: content)
    )
    for listener in current { listener(event) }
    DispatchQueue.main.asyncAfter(deadline: .now() + Self.answerTimeout) { [weak self] in
      self?.answer(requestId, presentation: "banner")
    }
  }

  func answer(_ requestId: String, presentation: String) {
    lock.lock()
    let completion = pending.removeValue(forKey: requestId)
    lock.unlock()
    completion?(presentation == "none" ? [] : Self.banner)
  }

  func add(_ listener: @escaping (NativeForegroundNotification) -> Void) -> UUID {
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

/// Action buttons and replies, kept until a JavaScript listener receives them: an action can
/// launch the app before its router exists.
final class NotificationResponses {
  static let shared = NotificationResponses()

  private let lock = NSLock()
  private var queued: [NativeNotificationResponse] = []
  private var listeners: [UUID: (NativeNotificationResponse) -> Void] = [:]

  func receive(_ response: UNNotificationResponse) {
    let content = response.notification.request.content
    let event = NativeNotificationResponse(
      notificationId: ConversationNotifications.notificationId(of: response.notification.request.identifier),
      actionId: response.actionIdentifier,
      text: (response as? UNTextInputNotificationResponse)?.userText,
      url: NotificationPayload.url(of: content),
      data: NotificationPayload.data(of: content),
      conversationId: ConversationNotifications.conversationId(of: content)
    )
    lock.lock()
    let current = Array(listeners.values)
    if current.isEmpty { queued.append(event) }
    lock.unlock()
    for listener in current { listener(event) }
  }

  func add(_ listener: @escaping (NativeNotificationResponse) -> Void) -> UUID {
    let id = UUID()
    lock.lock()
    listeners[id] = listener
    let pending = queued
    queued = []
    lock.unlock()
    // Delivered after `addResponseListener` returns, so JavaScript is not re-entered from its own call.
    if !pending.isEmpty {
      DispatchQueue.main.async { for response in pending { listener(response) } }
    }
    return id
  }

  func remove(_ id: UUID) {
    lock.lock()
    listeners.removeValue(forKey: id)
    lock.unlock()
  }
}

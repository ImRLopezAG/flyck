internal import Foundation
internal import Intents
internal import UIKit
internal import UserNotifications

/// Message notifications as iOS communication notifications: each message from someone else is a
/// notification whose content is updated from a donated `INSendMessageIntent`, so it shows the
/// sender's picture. Messages of one conversation share its `threadIdentifier` and stack.
///
/// The content update needs the Communication Notifications entitlement and `INSendMessageIntent`
/// in `NSUserActivityTypes`, which `flyck setup` writes with the plugin's
/// `ios.communicationNotifications`. Without them the notification shows as an ordinary one.
enum ConversationNotifications {
  /// Separates a notification's id from the suffix that keeps each message's notification apart.
  static let separator: Character = "#"

  /// The id JavaScript gave a message's notification, without the per-message suffix.
  static func notificationId(of identifier: String) -> String {
    identifier.split(separator: separator, maxSplits: 1).first.map(String.init) ?? identifier
  }

  static func conversationId(of content: UNNotificationContent) -> String? {
    content.userInfo["conversationId"] as? String
  }

  /// Adds one notification for each message in `conversation` that someone else wrote. The user's
  /// own messages show nothing: iOS does not list them.
  static func add(
    _ conversation: NativeConversation,
    id: String,
    base: UNMutableNotificationContent,
    trigger: UNNotificationTrigger?
  ) async throws {
    let center = UNUserNotificationCenter.current()
    let me = await person(conversation.me ?? NativeConversationPerson(id: "me", name: "Me", avatar: nil), isMe: true)
    var people: [String: INPerson] = [:]
    let groupImage = await image(conversation.avatar)
    for message in conversation.messages {
      guard let sender = message.sender else { continue }
      let from: INPerson
      if let known = people[sender.id] {
        from = known
      } else {
        from = await person(sender, isMe: false)
        people[sender.id] = from
      }
      guard let content = base.mutableCopy() as? UNMutableNotificationContent else { continue }
      content.title = conversation.isGroup ? (conversation.title ?? sender.name) : sender.name
      if conversation.isGroup { content.subtitle = sender.name }
      content.body = message.text
      content.threadIdentifier = conversation.id
      var info = content.userInfo
      info["conversationId"] = conversation.id
      content.userInfo = info
      let shown = await communication(content, conversation: conversation, message: message, from: from, me: me, groupImage: groupImage)
      let identifier = "\(id)\(separator)\(UUID().uuidString)"
      try await center.add(UNNotificationRequest(identifier: identifier, content: shown, trigger: trigger))
    }
  }

  /// `content` updated from a donated incoming-message intent, or as it was when iOS refuses,
  /// such as without the entitlement.
  private static func communication(
    _ content: UNMutableNotificationContent,
    conversation: NativeConversation,
    message: NativeConversationMessage,
    from sender: INPerson,
    me: INPerson,
    groupImage: INImage?
  ) async -> UNNotificationContent {
    let group = conversation.isGroup ? conversation.title.map { INSpeakableString(spokenPhrase: $0) } : nil
    let intent = INSendMessageIntent(
      // A group needs the user and at least one other recipient; a direct chat needs none.
      recipients: conversation.isGroup ? [me, sender] : nil,
      outgoingMessageType: .outgoingMessageText,
      content: message.text,
      speakableGroupName: group,
      conversationIdentifier: conversation.id,
      serviceName: nil,
      sender: sender,
      attachments: nil
    )
    if group != nil, let groupImage {
      intent.setImage(groupImage, forParameterNamed: \.speakableGroupName)
    }
    let interaction = INInteraction(intent: intent, response: nil)
    interaction.direction = .incoming
    do {
      try await interaction.donate()
    } catch {
      // Siri suggestions are off or donations are unavailable; the update below may still work.
      NSLog("flyck: could not donate a message intent: \(error.localizedDescription)")
    }
    do {
      return try content.updating(from: intent)
    } catch {
      NSLog("flyck: a message notification shows without its sender's picture: \(error.localizedDescription)")
      return content
    }
  }

  private static func person(_ person: NativeConversationPerson, isMe: Bool) async -> INPerson {
    INPerson(
      personHandle: INPersonHandle(value: person.id, type: .unknown),
      nameComponents: nil,
      displayName: person.name,
      image: await image(person.avatar),
      contactIdentifier: nil,
      customIdentifier: person.id,
      isMe: isMe,
      suggestionType: .none
    )
  }

  /// An avatar from a `data:` URL, a file, an `http(s)` URL or the asset catalog; nil without one.
  static func image(_ source: String?) async -> INImage? {
    guard let source, let data = await imageData(source) else { return nil }
    return INImage(imageData: data)
  }

  private static func imageData(_ source: String) async -> Data? {
    if source.hasPrefix("data:") {
      guard let comma = source.firstIndex(of: ",") else { return nil }
      return Data(base64Encoded: String(source[source.index(after: comma)...]))
    }
    if source.hasPrefix("http://") || source.hasPrefix("https://") {
      guard let url = URL(string: source) else { return nil }
      do {
        let (data, response) = try await URLSession.shared.data(from: url)
        guard let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode) else { return nil }
        return data
      } catch {
        NSLog("flyck: could not download a notification image: \(error.localizedDescription)")
        return nil
      }
    }
    if source.hasPrefix("file://"), let url = URL(string: source) { return try? Data(contentsOf: url) }
    if source.hasPrefix("/") { return FileManager.default.contents(atPath: source) }
    return await MainActor.run { UIImage(named: source)?.pngData() }
  }

  /// Removes the delivered notifications of conversation `id`.
  static func clear(_ id: String) {
    let center = UNUserNotificationCenter.current()
    center.getDeliveredNotifications { delivered in
      let ids = delivered.filter { $0.request.content.threadIdentifier == id }.map(\.request.identifier)
      if !ids.isEmpty { center.removeDeliveredNotifications(withIdentifiers: ids) }
    }
  }

  /// Removes notification `id` and every message notification it posted, pending or shown.
  static func cancel(_ id: String) {
    let center = UNUserNotificationCenter.current()
    let prefix = "\(id)\(separator)"
    let matches = { (identifier: String) in identifier == id || identifier.hasPrefix(prefix) }
    center.getPendingNotificationRequests { pending in
      center.removePendingNotificationRequests(withIdentifiers: pending.map(\.identifier).filter(matches))
    }
    center.getDeliveredNotifications { delivered in
      center.removeDeliveredNotifications(withIdentifiers: delivered.map(\.request.identifier).filter(matches))
    }
  }
}

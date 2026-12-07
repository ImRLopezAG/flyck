internal import Foundation
internal import UIKit
public import UserNotifications
public enum PermissionRequests {
  public static func notifications(provisional: Bool = false) async throws -> UNAuthorizationStatus {
    let center = UNUserNotificationCenter.current()
    var options: UNAuthorizationOptions = [.alert, .badge, .sound]
    if provisional { options.insert(.provisional) }
    _ = try await center.requestAuthorization(options: options)
    let status = await center.notificationSettings().authorizationStatus
    if status == .authorized || status == .ephemeral || status == .provisional {
      await MainActor.run { UIApplication.shared.registerForRemoteNotifications() }
    }
    return status
  }
}

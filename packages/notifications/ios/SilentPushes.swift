internal import Flyck
internal import Foundation
internal import NitroModules
internal import NitroUIRenderer
internal import os
internal import UIKit

/// A silent push the OS delivered, until JavaScript completes it or its deadline arrives.
struct SilentPush {
  let id = UUID().uuidString
  let data: String
  /// Tells iOS the push is handled.
  let finish: (UIBackgroundFetchResult) -> Void
}

/// Hands silent pushes to JavaScript on the main thread, on the runtime `FlyckAppDelegate`
/// starts at launch. A push that wakes the app before JavaScript sets its handler waits for it,
/// except in Debug with no dev runtime, where it is skipped. iOS gives a silent push about 30
/// seconds, and ends the app without warning after that, so a push JavaScript has not completed
/// after `deadline` is expired and finished here.
final class SilentPushDispatcher {
  static let shared = SilentPushDispatcher()
  static let log = Logger(subsystem: "dev.flyck", category: "silent-push")
  /// Shorter than iOS's own limit, so the completion handler is always called.
  static let deadline: TimeInterval = 25

  private var onPush: ((String, String) -> Void)?
  private var onExpire: ((String) -> Void)?
  private var waiting: [SilentPush] = []
  private var running: [String: SilentPush] = [:]

  func setHandler(onPush: @escaping (String, String) -> Void, onExpire: @escaping (String) -> Void) {
    onMain {
      self.onPush = onPush
      self.onExpire = onExpire
      let waiting = self.waiting
      self.waiting = []
      for push in waiting { self.start(push) }
    }
  }

  /// The payload's keys other than `aps`, as a JSON object; `{}` when they are not JSON.
  static func json(of userInfo: [AnyHashable: Any]) -> String {
    var custom: [String: Any] = [:]
    for (key, value) in userInfo {
      guard let key = key as? String, key != "aps" else { continue }
      custom[key] = value
    }
    guard JSONSerialization.isValidJSONObject(custom),
      let data = try? JSONSerialization.data(withJSONObject: custom),
      let text = String(data: data, encoding: .utf8)
    else { return "{}" }
    return text
  }

  /// Whether the payload asks for a background run: `aps.content-available` is 1.
  static func isSilent(_ userInfo: [AnyHashable: Any]) -> Bool {
    guard let aps = userInfo["aps"] as? [AnyHashable: Any] else { return false }
    if let flag = aps["content-available"] as? Int { return flag == 1 }
    if let flag = aps["content-available"] as? String { return flag == "1" }
    return false
  }

  func receive(_ userInfo: [AnyHashable: Any], completion: @escaping (UIBackgroundFetchResult) -> Void) {
    guard Self.isSilent(userInfo) else { return completion(.noData) }
    let push = SilentPush(data: Self.json(of: userInfo), finish: completion)
    onMain {
      if self.onPush != nil {
        self.start(push)
      } else if FlyckAppDelegate.isDebugWithoutRuntime {
        Self.log.info(
          "Skipped silent push: no dev runtime is running. Open the app connected to the dev server to run it in Debug."
        )
        push.finish(.failed)
      } else {
        self.waiting.append(push)
        self.armDeadline(push.id)
      }
    }
  }

  func complete(_ pushId: String, success: Bool) {
    onMain { self.running.removeValue(forKey: pushId)?.finish(success ? .newData : .failed) }
  }

  private func start(_ push: SilentPush) {
    running[push.id] = push
    onPush?(push.id, push.data)
    armDeadline(push.id)
  }

  private func armDeadline(_ pushId: String) {
    DispatchQueue.main.asyncAfter(deadline: .now() + Self.deadline) { [weak self] in self?.expire(pushId) }
  }

  /// The deadline arrived: JavaScript's signal aborts and the push ends as failed.
  private func expire(_ pushId: String) {
    if let index = waiting.firstIndex(where: { $0.id == pushId }) {
      waiting.remove(at: index).finish(.failed)
      return
    }
    guard let push = running.removeValue(forKey: pushId) else { return }
    onExpire?(pushId)
    push.finish(.failed)
  }

  private func onMain(_ work: @escaping () -> Void) {
    if Thread.isMainThread { work() } else { DispatchQueue.main.async(execute: work) }
  }
}

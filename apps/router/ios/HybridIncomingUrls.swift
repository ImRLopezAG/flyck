internal import Foundation
internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

/// Keeps the URLs `NitroRouterSceneDelegate` forwards: the launch URL until JavaScript asks for
/// it, and later URLs until a listener receives them.
final class IncomingUrlStore {
  static let shared = IncomingUrlStore()

  private let lock = NSLock()
  private var launchUrl: String?
  private var launchTaken = false
  private var queued: [String] = []
  private var listeners: [UUID: (String) -> Void] = [:]

  /// A scene is connecting: the URL it was opened with, if any, is its launch URL. One the
  /// store kept for an earlier scene must not open again.
  func beginLaunch() {
    lock.lock()
    launchUrl = nil
    launchTaken = false
    queued = []
    lock.unlock()
  }

  func receive(_ url: URL) {
    let text = url.absoluteString
    lock.lock()
    // Until JavaScript asks, the first URL is the launch URL, however the system delivered it.
    if !launchTaken && launchUrl == nil {
      launchUrl = text
      lock.unlock()
      return
    }
    let current = Array(listeners.values)
    if current.isEmpty { queued.append(text) }
    lock.unlock()
    for listener in current { listener(text) }
  }

  func takeInitialUrl() -> String? {
    lock.lock()
    defer { lock.unlock() }
    // Kept, so a JavaScript reload in development starts at the launch URL again.
    launchTaken = true
    return launchUrl
  }

  func add(_ listener: @escaping (String) -> Void) -> UUID {
    let id = UUID()
    lock.lock()
    listeners[id] = listener
    let pending = queued
    queued = []
    lock.unlock()
    // Delivered after `addListener` returns, so JavaScript is not re-entered from its own call.
    if !pending.isEmpty {
      DispatchQueue.main.async { for url in pending { listener(url) } }
    }
    return id
  }

  func remove(_ id: UUID) {
    lock.lock()
    listeners.removeValue(forKey: id)
    lock.unlock()
  }
}

final class HybridIncomingUrls: HybridIncomingUrlsSpec {
  func takeInitialUrl() throws -> String? {
    IncomingUrlStore.shared.takeInitialUrl()
  }

  func addListener(listener: any Callback<(String), Void>) throws -> UrlSubscription {
    let id = IncomingUrlStore.shared.add { url in
      do {
        try listener.callSync(url)
      } catch {
        UIErrorHandler.report(error)
      }
    }
    return UrlSubscription(remove: .native { IncomingUrlStore.shared.remove(id) })
  }

  func prepareRelaunch(url: String?) throws {
    IncomingUrlStore.shared.beginLaunch()
    if let url, let parsed = URL(string: url) { IncomingUrlStore.shared.receive(parsed) }
  }

  func isReduceMotionEnabled() throws -> Bool {
    UIAccessibility.isReduceMotionEnabled
  }
}

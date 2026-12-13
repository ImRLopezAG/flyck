public import Foundation
internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

/// Where an incoming URL came from, as `router.openUrl`'s `source`.
public enum IncomingSource: String {
  case link
  case shortcut
  case handoff
  // notifications-routing — begin
  case notification
  // notifications-routing — end
  // search-indexing — begin
  case search
  // search-indexing — end
}

/// Keeps the URLs `FlyckSceneDelegate` forwards, with their sources: each window's launch
/// URL until its router asks for it, and later URLs until a listener receives them. Every scene
/// shares one JavaScript runtime, so routers pick their own window's URLs by window id.
public final class IncomingUrlStore {
  public static let shared = IncomingUrlStore()

  /// The launch URL a relaunch from development tooling hands to whichever window asks first.
  private static let anyWindow = ""

  private let lock = NSLock()
  private var launchUrls: [String: IncomingUrl] = [:]
  private var launchTaken: Set<String> = []
  private var queued: [IncomingUrl] = []
  private var listeners: [UUID: (IncomingUrl) -> Void] = [:]

  /// A scene is connecting: the URL it was opened with, if any, is its launch URL. Other windows
  /// keep theirs, and URLs waiting for listeners stay queued.
  func beginLaunch(_ windowId: String) {
    lock.lock()
    launchUrls[windowId] = nil
    launchTaken.remove(windowId)
    lock.unlock()
  }

  public func receive(_ url: URL, source: IncomingSource = .link, windowId: String? = nil) {
    receive(url.absoluteString, source: source, windowId: windowId)
  }

  /// `url` is a URL, or an app href for shortcuts and Handoff. With a `windowId`, only that
  /// window's router opens it; until that router asks, it is the window's launch URL.
  public func receive(_ url: String, source: IncomingSource, windowId: String? = nil) {
    let incoming = IncomingUrl(url: url, source: source.rawValue, windowId: windowId)
    let window = windowId ?? Self.anyWindow
    lock.lock()
    // notifications-routing — begin
    // A URL for any window, such as a notification tap, is a launch URL only until some window's
    // router has asked; one that arrives later must reach a listener instead.
    let launching = windowId == nil ? launchTaken.isEmpty : !launchTaken.contains(window)
    // notifications-routing — end
    if launching && launchUrls[window] == nil {
      launchUrls[window] = incoming
      lock.unlock()
      return
    }
    let current = Array(listeners.values)
    if current.isEmpty { queued.append(incoming) }
    lock.unlock()
    for listener in current { listener(incoming) }
  }

  func takeInitialUrl(_ windowId: String) -> IncomingUrl? {
    lock.lock()
    defer { lock.unlock() }
    // Kept, so a JavaScript reload in development starts at the launch URL again.
    launchTaken.insert(windowId)
    return launchUrls[windowId] ?? launchUrls[Self.anyWindow]
  }

  /// The next launch of every window starts at `url`, or at no URL.
  func prepareRelaunch(_ url: String?) {
    lock.lock()
    launchUrls = [:]
    launchTaken = []
    queued = []
    if let url { launchUrls[Self.anyWindow] = IncomingUrl(url: url, source: IncomingSource.link.rawValue, windowId: nil) }
    lock.unlock()
  }

  func add(_ listener: @escaping (IncomingUrl) -> Void) -> UUID {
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

/// The install's random secret, created on first use and kept in the app's own defaults.
public enum InstallToken {
  private static let key = "dev.flyck.install-token"

  public static var value: String {
    if let token = UserDefaults.standard.string(forKey: key) { return token }
    let token = UUID().uuidString.replacingOccurrences(of: "-", with: "").lowercased()
    UserDefaults.standard.set(token, forKey: key)
    return token
  }
}

final class HybridIncomingUrls: HybridIncomingUrlsSpec {
  /// Removes this runtime's listeners from the shared stores when the runtime releases this object.
  private let runtimeListeners = RuntimeListeners()

  func takeInitialUrl(windowId: String) throws -> IncomingUrl? {
    IncomingUrlStore.shared.takeInitialUrl(windowId)
  }

  func installToken() throws -> String {
    InstallToken.value
  }

  func addListener(listener: any Callback<(IncomingUrl), Void>) throws -> UrlSubscription {
    let id = IncomingUrlStore.shared.add { url in
      do {
        try listener.callSync(url)
      } catch {
        UIErrorHandler.report(error)
      }
    }
    // Also removed when the runtime that made this object closes, so a reload leaves no listener behind.
    let dispose = runtimeListeners.add { IncomingUrlStore.shared.remove(id) }
    return UrlSubscription(remove: .native { dispose() })
  }

  func prepareRelaunch(url: String?) throws {
    IncomingUrlStore.shared.prepareRelaunch(url)
  }

  func isReduceMotionEnabled() throws -> Bool {
    UIAccessibility.isReduceMotionEnabled
  }
}

internal import Foundation
public import NitroUIRuntime
public import UIKit

/// The scene delegate of a flyck app: Nitro UI's, plus the URLs the app is opened with
/// each scene's app state, and its navigation state across a system-initiated close.
/// Adopt it by making the app's `SceneDelegate` subclass it.
open class FlyckSceneDelegate: NitroUISceneDelegate {
  open override func scene(
    _ scene: UIScene,
    willConnectTo session: UISceneSession,
    options connectionOptions: UIScene.ConnectionOptions
  ) {
    // Recorded before the app mounts, so the scene's router follows this scene's state.
    let windowId = Self.windowId(scene)
    AppLifecycleStore.shared.connect(windowId)
    AppLifecycleStore.shared.report(windowId, Self.state(of: scene))
    // The system gives a scene its restoration activity back only when it, not the user, closed it.
    if let restored = Self.navigationState(session.stateRestorationActivity) {
      NavigationStateStore.shared.restore(windowId, restored)
    }
    // Recorded before the app mounts, so the router's first load can start at it.
    IncomingUrlStore.shared.beginLaunch(windowId)
    if let url = connectionOptions.urlContexts.first?.url {
      Self.open(url, scene: scene, windowId: windowId)
    } else if let shortcut = connectionOptions.shortcutItem, let windowScene = scene as? UIWindowScene {
      Self.performShortcut(shortcut, windowScene: windowScene, windowId: windowId)
    } else if let activity = connectionOptions.userActivities.first {
      Self.continueActivity(activity, scene: scene, windowId: windowId)
    }
    for subscriber in FlyckSubscriberRegistry.sceneSubscribers {
      subscriber.scene(scene, willConnectTo: session, options: connectionOptions, windowId: windowId)
    }
    super.scene(scene, willConnectTo: session, options: connectionOptions)
  }

  /// A custom-scheme URL while running. Nitro UI's delegate does not implement it, so there is no `super` to call.
  open func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
    for context in URLContexts {
      Self.open(context.url, scene: scene, windowId: Self.windowId(scene))
    }
  }

  /// A universal link, or a Handoff or Spotlight continuation, while running. Nitro UI's
  /// delegate does not implement it, so there is no `super` to call.
  open func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
    Self.continueActivity(userActivity, scene: scene, windowId: Self.windowId(scene))
  }

  /// A home-screen shortcut tap while running. Nitro UI's delegate does not implement it, so
  /// there is no `super` to call.
  open func windowScene(
    _ windowScene: UIWindowScene,
    performActionFor shortcutItem: UIApplicationShortcutItem,
    completionHandler: @escaping (Bool) -> Void
  ) {
    completionHandler(Self.performShortcut(shortcutItem, windowScene: windowScene, windowId: Self.windowId(windowScene)))
  }

  /// A URL goes to the router unless a subscriber consumes it.
  private static func open(_ url: URL, scene: UIScene, windowId: String) {
    for subscriber in FlyckSubscriberRegistry.sceneSubscribers where subscriber.scene(scene, open: url, windowId: windowId) {
      return
    }
    IncomingUrlStore.shared.receive(url, windowId: windowId)
  }

  @discardableResult
  private static func performShortcut(
    _ shortcutItem: UIApplicationShortcutItem,
    windowScene: UIWindowScene,
    windowId: String
  ) -> Bool {
    if let href = RouterActivityKeys.href(of: shortcutItem) {
      IncomingUrlStore.shared.receive(href, source: .shortcut, windowId: windowId)
      return true
    }
    return FlyckSubscriberRegistry.sceneSubscribers.contains {
      $0.windowScene(windowScene, performActionFor: shortcutItem, windowId: windowId)
    }
  }

  private static func continueActivity(_ activity: NSUserActivity, scene: UIScene, windowId: String) {
    if let url = webpageURL(activity) {
      open(url, scene: scene, windowId: windowId)
    } else if let href = RouterActivityKeys.href(of: activity) {
      // A Spotlight result opens the indexed activity through the same continuation.
      IncomingUrlStore.shared.receive(href, source: .handoff, windowId: windowId)
    } else if FlyckSubscriberRegistry.sceneSubscribers.contains(where: {
      $0.scene(scene, continue: activity, windowId: windowId)
    }) {
      // A subscriber's activity, such as a Spotlight result for an entry flyck indexed.
    } else if let href = RouterActivityKeys.windowHref(of: activity) {
      // A window `openWindow` opened starts at its href.
      IncomingUrlStore.shared.receive(href, source: .link, windowId: windowId)
    }
  }

  open override func sceneDidBecomeActive(_ scene: UIScene) {
    super.sceneDidBecomeActive(scene)
    for subscriber in FlyckSubscriberRegistry.sceneSubscribers { subscriber.sceneDidBecomeActive(scene) }
    AppLifecycleStore.shared.report(Self.windowId(scene), .active)
  }

  // Nitro UI's delegate does not implement the next three, so there is no `super` to call.
  // Subclasses that override them call `super`.
  open func sceneWillResignActive(_ scene: UIScene) {
    // Subscribers first, so a cover is up before the system snapshots the window for the app switcher.
    for subscriber in FlyckSubscriberRegistry.sceneSubscribers { subscriber.sceneWillResignActive(scene) }
    AppLifecycleStore.shared.report(Self.windowId(scene), .inactive)
  }

  open func sceneWillEnterForeground(_ scene: UIScene) {
    for subscriber in FlyckSubscriberRegistry.sceneSubscribers { subscriber.sceneWillEnterForeground(scene) }
    AppLifecycleStore.shared.report(Self.windowId(scene), .inactive)
  }

  open func sceneDidEnterBackground(_ scene: UIScene) {
    for subscriber in FlyckSubscriberRegistry.sceneSubscribers { subscriber.sceneDidEnterBackground(scene) }
    AppLifecycleStore.shared.report(Self.windowId(scene), .background)
  }

  open override func sceneDidDisconnect(_ scene: UIScene) {
    for subscriber in FlyckSubscriberRegistry.sceneSubscribers { subscriber.sceneDidDisconnect(scene) }
    super.sceneDidDisconnect(scene)
  }

  /// What the system keeps for the scene when it closes it: the router's latest navigation
  /// snapshot. Nitro UI's delegate does not implement it, so there is no `super` to call.
  open func stateRestorationActivity(for scene: UIScene) -> NSUserActivity? {
    guard let snapshot = NavigationStateStore.shared.snapshot(of: Self.windowId(scene)) else { return nil }
    let activity = NSUserActivity(activityType: Self.navigationStateActivity)
    activity.addUserInfoEntries(from: [
      "snapshot": snapshot,
      "savedAt": Date().timeIntervalSince1970 * 1000,
    ])
    return activity
  }

  private static let navigationStateActivity = "dev.flyck.navigation-state"

  private static func navigationState(_ activity: NSUserActivity?) -> SavedNavigationState? {
    guard let activity, activity.activityType == navigationStateActivity,
      let snapshot = activity.userInfo?["snapshot"] as? String,
      let savedAt = activity.userInfo?["savedAt"] as? Double
    else { return nil }
    return SavedNavigationState(snapshot: snapshot, savedAt: savedAt)
  }

  private static func windowId(_ scene: UIScene) -> String {
    scene.session.persistentIdentifier
  }

  private static func state(of scene: UIScene) -> WindowState {
    switch scene.activationState {
    case .foregroundActive: .active
    // A connecting scene is not attached yet and goes to the foreground next.
    case .foregroundInactive, .unattached: .inactive
    default: .background
    }
  }

  private static func webpageURL(_ activity: NSUserActivity) -> URL? {
    activity.activityType == NSUserActivityTypeBrowsingWeb ? activity.webpageURL : nil
  }
}

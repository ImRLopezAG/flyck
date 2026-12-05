internal import Foundation
public import NitroUIRuntime
public import UIKit

/// The scene delegate of a nitro-router app: Nitro UI's, plus the URLs the app is opened with
/// each scene's app state, and its navigation state across a system-initiated close.
/// Adopt it by making the app's `SceneDelegate` subclass it.
open class NitroRouterSceneDelegate: NitroUISceneDelegate {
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
      IncomingUrlStore.shared.receive(url, windowId: windowId)
    } else if let href = connectionOptions.shortcutItem.flatMap(RouterActivityKeys.href(of:)) {
      IncomingUrlStore.shared.receive(href, source: .shortcut, windowId: windowId)
    } else if let activity = connectionOptions.userActivities.first {
      Self.continueActivity(activity, windowId: windowId)
    }
    super.scene(scene, willConnectTo: session, options: connectionOptions)
  }

  /// A custom-scheme URL while running. Nitro UI's delegate does not implement it, so there is no `super` to call.
  open func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
    for context in URLContexts {
      IncomingUrlStore.shared.receive(context.url, windowId: Self.windowId(scene))
    }
  }

  /// A universal link, or a Handoff or Spotlight continuation, while running. Nitro UI's
  /// delegate does not implement it, so there is no `super` to call.
  open func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
    Self.continueActivity(userActivity, windowId: Self.windowId(scene))
  }

  /// A home-screen shortcut tap while running. Nitro UI's delegate does not implement it, so
  /// there is no `super` to call.
  open func windowScene(
    _ windowScene: UIWindowScene,
    performActionFor shortcutItem: UIApplicationShortcutItem,
    completionHandler: @escaping (Bool) -> Void
  ) {
    guard let href = RouterActivityKeys.href(of: shortcutItem) else { return completionHandler(false) }
    IncomingUrlStore.shared.receive(href, source: .shortcut, windowId: Self.windowId(windowScene))
    completionHandler(true)
  }

  private static func continueActivity(_ activity: NSUserActivity, windowId: String) {
    if let url = webpageURL(activity) {
      IncomingUrlStore.shared.receive(url, windowId: windowId)
    } else if let href = RouterActivityKeys.href(of: activity) {
      // A Spotlight result opens the indexed activity through the same continuation.
      IncomingUrlStore.shared.receive(href, source: .handoff, windowId: windowId)
    // search-indexing — begin
    } else if let href = SearchIndexKeys.href(of: activity) {
      // A Spotlight result for an entry nitro-router indexed.
      IncomingUrlStore.shared.receive(href, source: .search, windowId: windowId)
    // search-indexing — end
    } else if let href = RouterActivityKeys.windowHref(of: activity) {
      // A window `openWindow` opened starts at its href.
      IncomingUrlStore.shared.receive(href, source: .link, windowId: windowId)
    }
  }

  open override func sceneDidBecomeActive(_ scene: UIScene) {
    super.sceneDidBecomeActive(scene)
    // screen-security — begin
    PrivacyShield.shared.uncoverScreen(scene)
    ScreenSecurityStore.shared.secureNewWindows()
    // screen-security — end
    AppLifecycleStore.shared.report(Self.windowId(scene), .active)
  }

  // Nitro UI's delegate does not implement the next three, so there is no `super` to call.
  // Subclasses that override them call `super`.
  open func sceneWillResignActive(_ scene: UIScene) {
    // biometric — begin
    // Covered now, before the system snapshots the window for the app switcher.
    PrivacyShield.shared.cover(scene)
    // biometric — end
    AppLifecycleStore.shared.report(Self.windowId(scene), .inactive)
  }

  open func sceneWillEnterForeground(_ scene: UIScene) {
    AppLifecycleStore.shared.report(Self.windowId(scene), .inactive)
  }

  open func sceneDidEnterBackground(_ scene: UIScene) {
    AppLifecycleStore.shared.report(Self.windowId(scene), .background)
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

  private static let navigationStateActivity = "dev.nitro-router.navigation-state"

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

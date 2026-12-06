#if canImport(UIKit)
public import Foundation
public import UIKit

/// Hooks a package into each scene's events without the app changing `FlyckSceneDelegate`.
/// Declared in the package's `flyck-module.json` like `FlyckAppDelegateSubscriber`. `windowId` is
/// the scene's id, the one the router and `AppLifecycleStore` use. Every requirement has a default
/// that does nothing.
public protocol FlyckSceneSubscriber: AnyObject {
  /// A scene connects, after the core recorded its state and launch URL and before the app mounts.
  func scene(
    _ scene: UIScene,
    willConnectTo session: UISceneSession,
    options connectionOptions: UIScene.ConnectionOptions,
    windowId: String
  )

  /// A URL the scene was opened with or continued with, at connect or while running. Returns
  /// whether this subscriber consumed it, so the router does not route it.
  func scene(_ scene: UIScene, open url: URL, windowId: String) -> Bool

  /// A Handoff, Spotlight or universal-link continuation the core does not route itself, at connect
  /// or while running. Returns whether this subscriber handled it.
  func scene(_ scene: UIScene, continue userActivity: NSUserActivity, windowId: String) -> Bool

  /// A home-screen shortcut the core does not route itself. Returns whether this subscriber handled it.
  func windowScene(_ windowScene: UIWindowScene, performActionFor shortcutItem: UIApplicationShortcutItem, windowId: String)
    -> Bool

  func sceneDidBecomeActive(_ scene: UIScene)
  func sceneWillResignActive(_ scene: UIScene)
  func sceneWillEnterForeground(_ scene: UIScene)
  func sceneDidEnterBackground(_ scene: UIScene)
  func sceneDidDisconnect(_ scene: UIScene)
}

extension FlyckSceneSubscriber {
  public func scene(
    _ scene: UIScene,
    willConnectTo session: UISceneSession,
    options connectionOptions: UIScene.ConnectionOptions,
    windowId: String
  ) {}
  public func scene(_ scene: UIScene, open url: URL, windowId: String) -> Bool { false }
  public func scene(_ scene: UIScene, continue userActivity: NSUserActivity, windowId: String) -> Bool { false }
  public func windowScene(
    _ windowScene: UIWindowScene,
    performActionFor shortcutItem: UIApplicationShortcutItem,
    windowId: String
  ) -> Bool { false }
  public func sceneDidBecomeActive(_ scene: UIScene) {}
  public func sceneWillResignActive(_ scene: UIScene) {}
  public func sceneWillEnterForeground(_ scene: UIScene) {}
  public func sceneDidEnterBackground(_ scene: UIScene) {}
  public func sceneDidDisconnect(_ scene: UIScene) {}
}
#endif

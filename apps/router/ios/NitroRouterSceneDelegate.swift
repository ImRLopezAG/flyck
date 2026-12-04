internal import Foundation
public import NitroUIRuntime
public import UIKit

/// The scene delegate of a nitro-router app: Nitro UI's, plus the URLs the app is opened with
/// and each scene's app state.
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
    // Recorded before the app mounts, so the router's first load can start at it.
    if let url = connectionOptions.urlContexts.first?.url {
      IncomingUrlStore.shared.receive(url)
    } else if let url = connectionOptions.userActivities.lazy.compactMap(Self.webpageURL).first {
      IncomingUrlStore.shared.receive(url)
    }
    super.scene(scene, willConnectTo: session, options: connectionOptions)
  }

  /// A custom-scheme URL while running. Nitro UI's delegate does not implement it, so there is no `super` to call.
  open func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
    for context in URLContexts {
      IncomingUrlStore.shared.receive(context.url)
    }
  }

  /// A universal link while running. Nitro UI's delegate does not implement it, so there is no `super` to call.
  open func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
    if let url = Self.webpageURL(userActivity) {
      IncomingUrlStore.shared.receive(url)
    }
  }

  open override func sceneDidBecomeActive(_ scene: UIScene) {
    super.sceneDidBecomeActive(scene)
    AppLifecycleStore.shared.report(Self.windowId(scene), .active)
  }

  // Nitro UI's delegate does not implement the next three, so there is no `super` to call.
  // Subclasses that override them call `super`.
  open func sceneWillResignActive(_ scene: UIScene) {
    AppLifecycleStore.shared.report(Self.windowId(scene), .inactive)
  }

  open func sceneWillEnterForeground(_ scene: UIScene) {
    AppLifecycleStore.shared.report(Self.windowId(scene), .inactive)
  }

  open func sceneDidEnterBackground(_ scene: UIScene) {
    AppLifecycleStore.shared.report(Self.windowId(scene), .background)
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

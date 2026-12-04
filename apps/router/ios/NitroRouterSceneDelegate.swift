internal import Foundation
public import NitroUIRuntime
public import UIKit

/// The scene delegate of a nitro-router app: Nitro UI's, plus the URLs the app is opened with.
/// Adopt it by making the app's `SceneDelegate` subclass it.
open class NitroRouterSceneDelegate: NitroUISceneDelegate {
  open override func scene(
    _ scene: UIScene,
    willConnectTo session: UISceneSession,
    options connectionOptions: UIScene.ConnectionOptions
  ) {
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

  private static func webpageURL(_ activity: NSUserActivity) -> URL? {
    activity.activityType == NSUserActivityTypeBrowsingWeb ? activity.webpageURL : nil
  }
}

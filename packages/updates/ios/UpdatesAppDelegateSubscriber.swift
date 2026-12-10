internal import Foundation
public import Flyck
internal import NitroUIRuntime

/// Hands Nitro UI the bundle to run at launch and on every reload: the pending or current update
/// when one verifies, else the embedded bundle. It runs `early`, before Nitro UI loads JavaScript.
/// Debug builds load JavaScript from the dev server, which never asks.
public final class UpdatesAppDelegateSubscriber: FlyckAppDelegateSubscriber {
  public init() {}

  public func applicationDidFinishLaunching(_ launchOptions: [AnyHashable: Any]?) {
    NitroUIAppDelegate.bundleURLProvider = {
      let choice = UpdatesStore.shared.chooseLaunch()
      if let from = choice.rolledBackFrom {
        NSLog("[FlyckUpdates] Rolled back update %@: it did not mark itself healthy.", from)
      }
      return choice.path
    }
    NitroUIAppDelegate.bundleLoadFailed = { url, error in
      NSLog("[FlyckUpdates] Update bundle %@ threw while loading: %@", url.path, String(describing: error))
      let id = url.deletingLastPathComponent().lastPathComponent
      UpdatesStore.shared.launchFailed(id)
    }
  }
}

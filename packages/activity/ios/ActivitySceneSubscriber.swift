public import Flyck
public import UIKit
public final class ActivitySceneSubscriber: FlyckSceneSubscriber {
  public init() {}
  public func scene(_ scene: UIScene, continue activity: NSUserActivity, windowId: String) -> Bool {
    guard let href = RouterActivityKeys.href(of: activity) else { return false }
    IncomingUrlStore.shared.receive(href, source: .handoff, windowId: windowId)
    return true
  }
  public func windowScene(_ windowScene: UIWindowScene, performActionFor shortcut: UIApplicationShortcutItem, windowId: String) -> Bool {
    guard let href = RouterActivityKeys.href(of: shortcut) else { return false }
    IncomingUrlStore.shared.receive(href, source: .shortcut, windowId: windowId)
    return true
  }
}

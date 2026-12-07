public import Flyck
internal import Foundation
public import UIKit

/// Background transfers that finished while the app was not running: the session reconnects and
/// delivers them.
public final class TransfersAppDelegateSubscriber: FlyckAppDelegateSubscriber {
  public init() {}

  public func application(
    _ application: UIApplication,
    handleEventsForBackgroundURLSession identifier: String,
    completionHandler: @escaping () -> Void
  ) -> Bool {
    guard identifier == TransferStore.sessionIdentifier else { return false }
    TransferStore.shared.reconnect(completionHandler: completionHandler)
    return true
  }
}

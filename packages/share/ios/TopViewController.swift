internal import UIKit

/// The view controller on top of the key window: the root, or what it presents, still showing.
func topViewController() -> UIViewController? {
  let window = UIApplication.shared.connectedScenes
    .compactMap { ($0 as? UIWindowScene)?.keyWindow }
    .first
  var top = window?.rootViewController
  while let presented = top?.presentedViewController, !presented.isBeingDismissed { top = presented }
  return top
}

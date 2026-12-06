internal import Foundation
internal import NitroModules
internal import StoreKit
internal import UIKit

/// `AppStore.requestReview(in:)`, or `SKStoreReviewController` before iOS 18. StoreKit decides whether
/// the prompt shows, and does not say.
final class HybridReview: HybridReviewSpec {
  func request() throws -> any Promise<Void> {
    .async {
      try await MainActor.run {
        let scene =
          UIApplication.shared.connectedScenes
          .compactMap { $0 as? UIWindowScene }
          .first { $0.activationState == .foregroundActive }
          ?? UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first
        guard let scene else { throw RuntimeError("There is no active scene to ask for a review in.") }
        if #available(iOS 18.0, *) {
          AppStore.requestReview(in: scene)
        } else {
          SKStoreReviewController.requestReview(in: scene)
        }
      }
    }
  }
}

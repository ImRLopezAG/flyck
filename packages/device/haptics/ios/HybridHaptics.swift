internal import Foundation
internal import NitroModules
internal import UIKit

/// System haptics through UIKit's feedback generators, which the system skips when haptics are off.
final class HybridHaptics: HybridHapticsSpec {
  private func onMain(_ work: @escaping () -> Void) {
    if Thread.isMainThread { work() } else { DispatchQueue.main.async(execute: work) }
  }

  func impact(style: HapticImpactStyle) throws {
    let uiStyle: UIImpactFeedbackGenerator.FeedbackStyle
    switch style {
    case .light: uiStyle = .light
    case .medium: uiStyle = .medium
    case .heavy: uiStyle = .heavy
    case .soft: uiStyle = .soft
    case .rigid: uiStyle = .rigid
    }
    onMain { UIImpactFeedbackGenerator(style: uiStyle).impactOccurred() }
  }

  func notify(type: HapticNotifyType) throws {
    let uiType: UINotificationFeedbackGenerator.FeedbackType
    switch type {
    case .success: uiType = .success
    case .warning: uiType = .warning
    case .error: uiType = .error
    }
    onMain { UINotificationFeedbackGenerator().notificationOccurred(uiType) }
  }

  func selection() throws {
    onMain { UISelectionFeedbackGenerator().selectionChanged() }
  }
}

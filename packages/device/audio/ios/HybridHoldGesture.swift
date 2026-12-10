internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

/// A `UILongPressGestureRecognizer` that never fails on movement and reports the finger's travel,
/// so one gesture covers hold-to-record, slide-to-cancel and slide-to-lock.
final class HybridHoldGesture: HybridHoldGestureSpec {
  private let recognizer = UILongPressGestureRecognizer()
  private weak var attached: UIView?
  private var start: CGPoint = .zero
  var onHold: (any Callback<(HoldPhase, Double, Double, Double), Void>)?

  override init() throws {
    try super.init()
    recognizer.minimumPressDuration = 0.2
    recognizer.allowableMovement = .greatestFiniteMagnitude
    recognizer.cancelsTouchesInView = true
    recognizer.addTarget(self, action: #selector(handle(_:)))
  }

  deinit {
    attached?.removeGestureRecognizer(recognizer)
  }

  var minimumPressDuration: Double {
    get { recognizer.minimumPressDuration }
    set { recognizer.minimumPressDuration = newValue }
  }

  func attach(view: any HybridViewSpec) throws {
    guard let host = (view as? any NitroUIRenderer.View)?.view else {
      throw AudioError.failed("HoldGesture.attach needs a renderer view.")
    }
    attached?.removeGestureRecognizer(recognizer)
    host.addGestureRecognizer(recognizer)
    attached = host
  }

  func detach() throws {
    attached?.removeGestureRecognizer(recognizer)
    attached = nil
  }

  @objc private func handle(_ recognizer: UILongPressGestureRecognizer) {
    let point = recognizer.location(in: recognizer.view?.window)
    let phase: HoldPhase
    switch recognizer.state {
    case .began:
      start = point
      phase = .began
    case .changed: phase = .moved
    case .ended: phase = .ended
    case .cancelled, .failed: phase = .cancelled
    default: return
    }
    // UIKit calls an action with no error out-parameter, so a JavaScript error is reported instead.
    do {
      let x = recognizer.location(in: recognizer.view).x
      try onHold?.callSync((phase, Double(point.x - start.x), Double(point.y - start.y), Double(x)))
    } catch {
      print("flyck: HoldGesture.onHold threw: \(error)")
    }
  }
}

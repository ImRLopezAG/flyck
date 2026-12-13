internal import Foundation
internal import NitroModules
internal import UIKit
internal import NitroUIRenderer

/// The longest accessibility text the inspector hands to JavaScript.
private let maxAccessibilityText = 80

/// A transparent layer over the key window that takes one tap instead of the app. Main thread only.
private final class TapCaptureLayer: UIView {
  var onTap: ((CGPoint) -> Void)?

  override init(frame: CGRect) {
    super.init(frame: frame)
    backgroundColor = .clear
    autoresizingMask = [.flexibleWidth, .flexibleHeight]
    accessibilityIdentifier = "flyck.devtools.tapCapture"
    addGestureRecognizer(UITapGestureRecognizer(target: self, action: #selector(tapped(_:))))
  }

  required init?(coder: NSCoder) { nil }

  @objc private func tapped(_ recognizer: UITapGestureRecognizer) {
    guard let window else { return }
    let point = recognizer.location(in: window)
    let callback = onTap
    onTap = nil
    removeFromSuperview()
    callback?(point)
  }
}

/// The one capture waiting for a tap, across every runtime. Main thread only.
private enum TapCaptures {
  static var current: TapCaptureLayer?

  static func stop(_ layer: TapCaptureLayer) {
    layer.onTap = nil
    layer.removeFromSuperview()
    if current === layer { current = nil }
  }
}

private func keyWindow() -> UIWindow? {
  UIApplication.shared.connectedScenes
    .compactMap { ($0 as? UIWindowScene)?.keyWindow }
    .first
}

/// The frontmost visible view under `point`, in `view`'s coordinates. Unlike `hitTest(_:with:)` it
/// reaches views that ignore touches, such as labels and images, since those are what a developer
/// points at.
private func deepestView(at point: CGPoint, in view: UIView) -> UIView? {
  // A capture started since the tap is not part of the app.
  guard !(view is TapCaptureLayer) else { return nil }
  guard !view.isHidden, view.alpha > 0.01, view.point(inside: point, with: nil) else { return nil }
  for child in view.subviews.reversed() {
    if let found = deepestView(at: child.convert(point, from: view), in: child) { return found }
  }
  return view
}

private func clipped(_ text: String?) -> String? {
  guard let text, !text.isEmpty else { return nil }
  return text.count > maxAccessibilityText ? String(text.prefix(maxAccessibilityText)) : text
}

private func role(of traits: UIAccessibilityTraits) -> String {
  if traits.contains(.button) { return "button" }
  if traits.contains(.header) { return "header" }
  if traits.contains(.link) { return "link" }
  if traits.contains(.image) { return "image" }
  if traits.contains(.staticText) { return "text" }
  return "none"
}

private func describe(_ view: UIView) -> InspectedNativeView {
  let attached = view.window != nil
  let frame = attached ? view.convert(view.bounds, to: nil) : .zero
  // The deepest hit may be an internal label inside the field.
  var parent: UIView? = view
  var secure = false
  while let node = parent {
    if (node as? UITextInputTraits)?.isSecureTextEntry == true {
      secure = true
      break
    }
    parent = node.superview
  }
  return InspectedNativeView(
    attached: attached,
    frame: InspectedFrame(
      x: Double(frame.origin.x),
      y: Double(frame.origin.y),
      width: Double(frame.size.width),
      height: Double(frame.size.height)
    ),
    nativeClass: String(describing: type(of: view)),
    hidden: view.isHidden,
    alpha: Double(view.alpha),
    accessibility: InspectedAccessibility(
      element: view.isAccessibilityElement,
      // Secure entry can put what was typed into the label; leave it out.
      label: secure ? nil : clipped(view.accessibilityLabel),
      hint: secure ? nil : clipped(view.accessibilityHint),
      role: role(of: view.accessibilityTraits),
      secure: secure
    )
  )
}

final class HybridViewInspector: HybridViewInspectorSpec {
  /// Removes a waiting capture when the runtime that asked for it closes.
  private let runtimeListeners = RuntimeListeners()

  func captureTap(onTap: any Callback<(TapPoint), Void>) throws -> TapCaptureSubscription {
    #if !DEBUG
    return TapCaptureSubscription(remove: .native {})
    #else
    // Set on the main thread before the layer can take a tap; read there only.
    final class Box: @unchecked Sendable { var layer: TapCaptureLayer? }
    let box = Box()
    let stop = {
      DispatchQueue.main.async {
        guard let layer = box.layer else { return }
        box.layer = nil
        TapCaptures.stop(layer)
      }
    }
    let dispose = runtimeListeners.add(stop)
    DispatchQueue.main.async {
      guard let window = keyWindow() else { return }
      if let previous = TapCaptures.current { TapCaptures.stop(previous) }
      let layer = TapCaptureLayer(frame: window.bounds)
      layer.onTap = { point in
        box.layer = nil
        TapCaptures.current = nil
        dispose()
        onTap.callAndForget(TapPoint(x: Double(point.x), y: Double(point.y)))
      }
      box.layer = layer
      TapCaptures.current = layer
      window.addSubview(layer)
    }
    return TapCaptureSubscription(remove: .native { dispose() })
    #endif
  }

  func hitTest(x: Double, y: Double, candidates: [(any HybridViewSpec)]) throws -> any Promise<InspectedHit> {
    let promise: any Promise<InspectedHit> = .pending()
    #if !DEBUG
    promise.resolve(result: InspectedHit(candidate: -1, hit: nil, target: nil))
    #else
    // Only the views go to the main thread; the hybrid objects stay with this call.
    let views: [UIView?] = candidates.map { candidate in
      guard let nitroView = candidate as? any View else { return nil }
      let view: UIView = nitroView.view
      return view
    }
    final class Views: @unchecked Sendable {
      let list: [UIView?]
      init(_ list: [UIView?]) { self.list = list }
    }
    let boxed = Views(views)
    DispatchQueue.main.async {
      let none = InspectedHit(candidate: -1, hit: nil, target: nil)
      guard let window = keyWindow() else { return promise.resolve(result: none) }
      let point = CGPoint(x: x, y: y)
      guard let hit = deepestView(at: point, in: window) else { return promise.resolve(result: none) }
      // Walk out from the hit view: the first candidate on the way is the innermost holding it.
      var current: UIView? = hit
      while let view = current {
        if let index = boxed.list.firstIndex(where: { $0 === view && $0?.window === window }) {
          return promise.resolve(
            result: InspectedHit(candidate: Double(index), hit: describe(hit), target: describe(view))
          )
        }
        current = view.superview
      }
      promise.resolve(result: InspectedHit(candidate: -1, hit: describe(hit), target: nil))
    }
    #endif
    return promise
  }
}

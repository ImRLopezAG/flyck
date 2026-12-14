internal import NitroUIRenderer
internal import UIKit

/// One short-lived, same-window handoff. All renderer calls are synchronous on main.
final class HybridSharedSnapshot: HybridSharedSnapshotSpec {
  private static let sensitive = NSHashTable<UIView>.weakObjects()
  private static let live = NSHashTable<HybridSharedSnapshot>.weakObjects()
  private weak var window: UIWindow?
  private weak var target: UIView?
  private var image: UIImageView?
  private var origin = CGRect.zero
  private var alpha: CGFloat?
  private var appliedAlpha: CGFloat = 0
  private var link: CADisplayLink?
  private var start: CFTimeInterval?
  private var duration: Double = 0
  private var observer: NSObjectProtocol?

  func setSensitive(view: any HybridViewSpec, sensitive: Bool) {
    guard let element = (view as? any View)?.view else { return }
    if sensitive {
      Self.sensitive.add(element)
      for handoff in Self.live.allObjects {
        guard let target = handoff.target else { continue }
        if element.isDescendant(of: target) || target.isDescendant(of: element) { handoff.cancel() }
      }
    } else {
      Self.sensitive.remove(element)
    }
  }

  private static func protectedAncestor(_ view: UIView) -> Bool {
    var parent = view.superview
    while let ancestor = parent {
      if sensitive.contains(ancestor) || ancestor.isHidden || ancestor.alpha == 0 { return true }
      parent = ancestor.superview
    }
    return false
  }

  private static func excluded(_ view: UIView) -> Bool {
    sensitive.contains(view) || view is UITextField || view is UITextView ||
      view.subviews.contains(where: excluded)
  }

  private var allowed: Bool {
    !ScreenSecurityStore.shared.blocking && !UIAccessibility.isReduceMotionEnabled &&
      !UIAccessibility.isVoiceOverRunning && UIApplication.shared.applicationState == .active
  }

  func capture(source: any HybridViewSpec) -> Bool {
    guard allowed, Self.live.allObjects.count < 4,
      let view = (source as? any View)?.view, let window = view.window,
      !view.isHidden, view.alpha > 0, !Self.protectedAncestor(view), !Self.excluded(view) else { return false }
    let bounds = view.bounds
    let scale = window.screen.scale
    guard bounds.width > 0, bounds.height > 0,
      bounds.width * scale <= 4096, bounds.height * scale <= 4096,
      bounds.width * bounds.height * scale * scale <= 2_000_000 else { return false }
    origin = view.convert(bounds, to: window)
    guard window.bounds.intersects(origin) else { return false }
    let format = UIGraphicsImageRendererFormat()
    format.scale = scale
    format.preferredRange = .standard
    let bitmap = UIGraphicsImageRenderer(bounds: bounds, format: format).image { context in
      (view.layer.presentation() ?? view.layer).render(in: context.cgContext)
    }
    let overlay = UIImageView(image: bitmap)
    overlay.frame = origin
    overlay.accessibilityElementsHidden = true
    overlay.isUserInteractionEnabled = false
    image = overlay
    self.window = window
    Self.live.add(self)
    observer = NotificationCenter.default.addObserver(
      forName: UIApplication.willResignActiveNotification, object: nil, queue: .main
    ) { [weak self] _ in self?.cancel() }
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) { [weak self] in
      if self?.start == nil { self?.cancel() }
    }
    return true
  }

  func play(destination: any HybridViewSpec, duration: Double) {
    guard allowed, image != nil, let view = (destination as? any View)?.view,
      duration > 0 else { return cancel() }
    target = view
    self.duration = duration
    let display = CADisplayLink(target: self, selector: #selector(tick))
    link = display
    display.add(to: .main, forMode: .common)
    tick()
  }

  @objc private func tick() {
    guard allowed, let window, let image, let target, !target.isHidden else { return cancel() }
    if let attached = target.window, attached !== window { return cancel() }
    guard target.window != nil, !target.bounds.isEmpty else {
      if start != nil { cancel() }
      return
    }
    let now = CACurrentMediaTime()
    if start == nil {
      guard !Self.protectedAncestor(target), !Self.excluded(target) else { return cancel() }
      window.addSubview(image)
      start = now
      alpha = target.alpha
      target.alpha = 0
    }
    guard target.alpha == appliedAlpha else { return cancel() }
    let t = min(1, (now - (start ?? now)) / duration)
    if t >= 1 { return cancel() }
    let progress = CGFloat(t * (2 - t))
    let end = target.convert(target.bounds, to: window)
    func mix(_ a: CGFloat, _ b: CGFloat) -> CGFloat { a + (b - a) * progress }
    image.frame = CGRect(x: mix(origin.minX, end.minX), y: mix(origin.minY, end.minY),
                         width: mix(origin.width, end.width), height: mix(origin.height, end.height))
    let fade = max(0, 4 * progress - 3)
    image.alpha = 1 - fade
    target.alpha = (alpha ?? 1) * fade
    appliedAlpha = target.alpha
  }

  func cancel() {
    link?.invalidate()
    link = nil
    if let observer { NotificationCenter.default.removeObserver(observer) }
    observer = nil
    if let alpha, target?.alpha == appliedAlpha { target?.alpha = alpha }
    target = nil
    image?.removeFromSuperview()
    image = nil
    Self.live.remove(self)
  }
}

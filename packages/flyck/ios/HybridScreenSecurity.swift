internal import Foundation
internal import NitroModules
internal import UIKit

/// Keeps windows out of screenshots and recordings, and reports captures.
///
/// A window's layer moves into the layer tree of a secure text field, which the system leaves
/// blank in screenshots, recordings and mirroring. A window whose layer cannot be moved there is
/// covered with an opaque view instead. It is undone when the screen stops asking.
final class ScreenSecurityStore {
  static let shared = ScreenSecurityStore()

  /// A window and the secure field its layer sits in, or the opaque cover hiding it when the
  /// layer could not be moved.
  private final class SecuredWindow {
    weak var window: UIWindow?
    let field = UITextField()
    var originalSuperlayer: CALayer?
    var opaqueCover: UIView?

    init(_ window: UIWindow) {
      self.window = window
      field.isSecureTextEntry = true
      field.isUserInteractionEnabled = false
      field.alpha = 0.011
      field.isAccessibilityElement = false
    }

    /// Moves the window's layer into the secure canvas and returns whether it got there. On
    /// failure nothing is left half moved and the window is covered instead.
    func secure() -> Bool {
      guard let window else { return false }
      if originalSuperlayer != nil { return true }
      if opaqueCover != nil { return false }
      guard let original = window.layer.superlayer else {
        addOpaqueCover(to: window)
        return false
      }
      field.frame = window.bounds
      window.addSubview(field)
      field.layoutIfNeeded()
      guard let canvas = Self.canvas(of: field) else {
        field.removeFromSuperview()
        addOpaqueCover(to: window)
        return false
      }
      originalSuperlayer = original
      original.addSublayer(field.layer)
      canvas.addSublayer(window.layer)
      // The move counts only if the layer really sits in the canvas inside the field.
      if window.layer.superlayer === canvas && Self.isInside(canvas, field.layer) { return true }
      undoMove(window)
      addOpaqueCover(to: window)
      return false
    }

    func restore() {
      if let window { undoMove(window) }
      opaqueCover?.removeFromSuperview()
      opaqueCover = nil
    }

    private func undoMove(_ window: UIWindow) {
      guard let original = originalSuperlayer else { return }
      field.layer.removeFromSuperlayer()
      original.addSublayer(window.layer)
      field.removeFromSuperview()
      originalSuperlayer = nil
    }

    /// The same opaque cover the app switcher shield shows, kept on top of the window.
    private func addOpaqueCover(to window: UIWindow) {
      let cover = UIView(frame: window.bounds)
      cover.autoresizingMask = [.flexibleWidth, .flexibleHeight]
      cover.backgroundColor = .systemBackground
      let blur = UIVisualEffectView(effect: UIBlurEffect(style: .systemThickMaterial))
      blur.frame = cover.bounds
      blur.autoresizingMask = [.flexibleWidth, .flexibleHeight]
      cover.addSubview(blur)
      cover.accessibilityElementsHidden = true
      window.addSubview(cover)
      opaqueCover = cover
    }

    /// Keeps the cover above views added after it.
    func raiseCover() {
      if let cover = opaqueCover { cover.superview?.bringSubviewToFront(cover) }
    }

    /// The secure field's canvas: the view whose type names a canvas, which is the one the
    /// system blanks. The sublayer order (first from iOS 17, last before) is only a fallback, and
    /// only for a layer of one of the field's own subviews.
    private static func canvas(of field: UITextField) -> CALayer? {
      let views = field.subviews
      if let named = views.first(where: { String(describing: type(of: $0)).contains("Canvas") }) { return named.layer }
      let sublayers = field.layer.sublayers ?? []
      let ordered: CALayer?
      if #available(iOS 17.0, *) { ordered = sublayers.first } else { ordered = sublayers.last }
      guard let ordered, views.contains(where: { $0.layer === ordered }) else { return nil }
      return ordered
    }

    private static func isInside(_ layer: CALayer, _ ancestor: CALayer) -> Bool {
      var current: CALayer? = layer
      while let one = current {
        if one === ancestor { return true }
        current = one.superlayer
      }
      return false
    }
  }

  private var secured: [ObjectIdentifier: SecuredWindow] = [:]
  private(set) var blocking = false
  private var windowObserver: NSObjectProtocol?

  /// Main thread. Returns whether every visible window's capture is blocked.
  func setBlocking(_ on: Bool) -> Bool {
    blocking = on
    if on {
      if windowObserver == nil {
        // A toast or alert window that shows later is held to the same rule.
        windowObserver = NotificationCenter.default.addObserver(
          forName: UIWindow.didBecomeVisibleNotification, object: nil, queue: .main
        ) { [weak self] _ in _ = self?.secureNewWindows() }
      }
      return secureNewWindows()
    }
    if let observer = windowObserver { NotificationCenter.default.removeObserver(observer) }
    windowObserver = nil
    for entry in secured.values { entry.restore() }
    secured.removeAll()
    return false
  }

  /// Secures each visible window not secured yet, covering any it could not. Main thread.
  /// Returns whether every window is secured.
  @discardableResult
  func secureNewWindows() -> Bool {
    guard blocking else { return false }
    secured = secured.filter { $0.value.window != nil }
    var all = true
    var any = false
    for scene in UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene }) {
      for window in scene.windows where !window.isHidden {
        any = true
        if let entry = secured[ObjectIdentifier(window)] {
          if entry.opaqueCover != nil {
            entry.raiseCover()
            all = false
          }
          continue
        }
        let entry = SecuredWindow(window)
        if !entry.secure() { all = false }
        secured[ObjectIdentifier(window)] = entry
      }
    }
    return all && any
  }

  private let lock = NSLock()
  private var listeners: [UUID: (CaptureEvent) -> Void] = [:]
  private var captureObservers: [NSObjectProtocol] = []

  func isRecording() -> Bool {
    let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
    return scenes.contains { $0.screen.isCaptured }
  }

  private func emit(_ event: CaptureEvent) {
    lock.lock()
    let receivers = Array(listeners.values)
    lock.unlock()
    for receiver in receivers { receiver(event) }
  }

  func add(_ listener: @escaping (CaptureEvent) -> Void) -> UUID {
    let id = UUID()
    lock.lock()
    listeners[id] = listener
    let first = listeners.count == 1
    lock.unlock()
    if first { DispatchQueue.main.async { self.observeCaptures() } }
    return id
  }

  func remove(_ id: UUID) {
    lock.lock()
    listeners.removeValue(forKey: id)
    let none = listeners.isEmpty
    lock.unlock()
    if none { DispatchQueue.main.async { self.stopObservingCaptures() } }
  }

  private func observeCaptures() {
    guard captureObservers.isEmpty else { return }
    let center = NotificationCenter.default
    captureObservers.append(
      center.addObserver(forName: UIApplication.userDidTakeScreenshotNotification, object: nil, queue: .main) {
        [weak self] _ in
        self?.emit(CaptureEvent(kind: .screenshot, active: true))
      })
    captureObservers.append(
      center.addObserver(forName: UIScreen.capturedDidChangeNotification, object: nil, queue: .main) {
        [weak self] _ in
        guard let self else { return }
        self.emit(CaptureEvent(kind: .recording, active: self.isRecording()))
      })
  }

  private func stopObservingCaptures() {
    lock.lock()
    let stillListening = !listeners.isEmpty
    lock.unlock()
    if stillListening { return }
    for observer in captureObservers { NotificationCenter.default.removeObserver(observer) }
    captureObservers.removeAll()
  }
}

final class HybridScreenSecurity: HybridScreenSecuritySpec {
  /// Removes this runtime's listeners from the shared stores when the runtime releases this object.
  private let runtimeListeners = RuntimeListeners()

  /// Returns whether capture is blocked: only a window layer confirmed inside the secure canvas
  /// counts. A window it could not secure is covered, so nothing sensitive shows.
  func setSecure(blockCapture: Bool, hideSwitcher: Bool) throws -> Bool {
    PrivacyShield.shared.setScreenHidesSwitcher(hideSwitcher)
    if Thread.isMainThread { return ScreenSecurityStore.shared.setBlocking(blockCapture) }
    return DispatchQueue.main.sync { ScreenSecurityStore.shared.setBlocking(blockCapture) }
  }

  func canDetectRecording() throws -> Bool { true }

  func isRecording() throws -> Bool {
    if Thread.isMainThread { return ScreenSecurityStore.shared.isRecording() }
    return DispatchQueue.main.sync { ScreenSecurityStore.shared.isRecording() }
  }

  func addCaptureListener(listener: any Callback<(CaptureEvent), Void>) throws -> CaptureSubscription {
    let id = ScreenSecurityStore.shared.add { event in listener.callAndForget(event) }
    // Also removed when the runtime that made this object closes, so a reload leaves no listener behind.
    let dispose = runtimeListeners.add { ScreenSecurityStore.shared.remove(id) }
    return CaptureSubscription(remove: .native { dispose() })
  }
}

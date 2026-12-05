internal import Foundation
internal import NitroModules
internal import UIKit

/// Keeps windows out of screenshots and recordings, and reports captures.
///
/// A window's layer moves into the layer tree of a secure text field, which the system leaves
/// blank in screenshots, recordings and mirroring. It is undone when the screen stops asking.
final class ScreenSecurityStore {
  static let shared = ScreenSecurityStore()

  /// A window and the secure field its layer sits in.
  private final class SecuredWindow {
    weak var window: UIWindow?
    let field = UITextField()
    var originalSuperlayer: CALayer?

    init(_ window: UIWindow) {
      self.window = window
      field.isSecureTextEntry = true
      field.isUserInteractionEnabled = false
      field.alpha = 0.011
      field.isAccessibilityElement = false
    }

    func secure() {
      guard let window, originalSuperlayer == nil else { return }
      originalSuperlayer = window.layer.superlayer
      field.frame = window.bounds
      window.addSubview(field)
      // The secure canvas is the field layer's first sublayer from iOS 17 and its last before.
      let canvas = Self.canvas(of: field)
      window.layer.superlayer?.addSublayer(field.layer)
      canvas?.addSublayer(window.layer)
    }

    func restore() {
      guard let window else { return }
      field.layer.removeFromSuperlayer()
      if let original = originalSuperlayer { original.addSublayer(window.layer) }
      field.removeFromSuperview()
      originalSuperlayer = nil
    }

    private static func canvas(of field: UITextField) -> CALayer? {
      if #available(iOS 17.0, *) { return field.layer.sublayers?.first }
      return field.layer.sublayers?.last
    }
  }

  private var secured: [ObjectIdentifier: SecuredWindow] = [:]
  private var blocking = false
  private var windowObserver: NSObjectProtocol?

  private let lock = NSLock()
  private var listeners: [UUID: (CaptureEvent) -> Void] = [:]
  private var captureObservers: [NSObjectProtocol] = []

  func setBlocking(_ on: Bool) {
    DispatchQueue.main.async {
      self.blocking = on
      if on {
        self.secureNewWindows()
        if self.windowObserver == nil {
          // A toast or alert window that shows later is held to the same rule.
          self.windowObserver = NotificationCenter.default.addObserver(
            forName: UIWindow.didBecomeVisibleNotification, object: nil, queue: .main
          ) { [weak self] _ in self?.secureNewWindows() }
        }
      } else {
        if let observer = self.windowObserver { NotificationCenter.default.removeObserver(observer) }
        self.windowObserver = nil
        for entry in self.secured.values { entry.restore() }
        self.secured.removeAll()
      }
    }
  }

  /// Secures each visible window not secured yet. Main thread.
  func secureNewWindows() {
    guard blocking else { return }
    secured = secured.filter { $0.value.window != nil }
    for scene in UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene }) {
      for window in scene.windows where !window.isHidden && secured[ObjectIdentifier(window)] == nil {
        let entry = SecuredWindow(window)
        entry.secure()
        secured[ObjectIdentifier(window)] = entry
      }
    }
  }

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
  func setSecure(blockCapture: Bool, hideSwitcher: Bool) throws {
    ScreenSecurityStore.shared.setBlocking(blockCapture)
    PrivacyShield.shared.setScreenHidesSwitcher(hideSwitcher)
  }

  func isRecording() throws -> Bool {
    if Thread.isMainThread { return ScreenSecurityStore.shared.isRecording() }
    return DispatchQueue.main.sync { ScreenSecurityStore.shared.isRecording() }
  }

  func addCaptureListener(listener: any Callback<(CaptureEvent), Void>) throws -> CaptureSubscription {
    let id = ScreenSecurityStore.shared.add { event in listener.callAndForget(event) }
    return CaptureSubscription(remove: .native { ScreenSecurityStore.shared.remove(id) })
  }
}

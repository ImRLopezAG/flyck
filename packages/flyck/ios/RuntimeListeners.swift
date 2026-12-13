public import Foundation

/// Removes the native listeners a Hybrid object registered for its JavaScript runtime when the
/// object goes, which is when that runtime closes: a reload in development, or a restart. Native
/// stores such as `AppLifecycleStore` outlive the runtime, and its callbacks can't be called once
/// it closes (Nitro logs "the underlying `Dispatcher` has already been destroyed" for each call).
/// A Hybrid object keeps one, and passes each listener's removal to `add`.
public final class RuntimeListeners: @unchecked Sendable {
  private let lock = NSLock()
  private var removers: [UUID: () -> Void] = [:]

  public init() {}

  /// Runs `remove` when this object goes. Returns the removal to call sooner, such as from a
  /// subscription's `remove`; it runs `remove` once and forgets it.
  public func add(_ remove: @escaping () -> Void) -> () -> Void {
    let id = UUID()
    lock.lock()
    removers[id] = remove
    lock.unlock()
    return { [weak self] in
      guard let self else { return }
      self.lock.lock()
      let pending = self.removers.removeValue(forKey: id)
      self.lock.unlock()
      pending?()
    }
  }

  deinit {
    for remove in removers.values { remove() }
  }
}

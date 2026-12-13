internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

// Only weak identity is read from the runtime thread, never UIKit properties.
private final class WeakElement: @unchecked Sendable {
  weak var element: UIView?
  init(_ element: UIView) { self.element = element }
}

final class HybridNativeViewLifetime: HybridNativeViewLifetimeSpec {
  func probe(view: any HybridViewSpec) throws -> ViewProbe? {
    #if DEBUG
    guard let native = view as? any View else { return nil }
    let handle = WeakElement(native.view)
    return ViewProbe(alive: .native { handle.element != nil })
    #else
    return nil
    #endif
  }
}

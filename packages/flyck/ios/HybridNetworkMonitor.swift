internal import Foundation
internal import Network
internal import NitroModules
internal import NitroUIRenderer

/// Watches the default network with one `NWPathMonitor` for the app's lifetime.
final class NetworkStore {
  static let shared = NetworkStore()

  private let lock = NSLock()
  private let monitor = NWPathMonitor()
  private var current = NetworkInfo(isConnected: true, type: .other, isExpensive: false)
  private var listeners: [UUID: (NetworkInfo) -> Void] = [:]

  private init() {
    monitor.pathUpdateHandler = { [weak self] path in self?.update(path) }
    monitor.start(queue: DispatchQueue(label: "flyck.network"))
  }

  private static func info(_ path: NWPath) -> NetworkInfo {
    let connected = path.status == .satisfied
    let type: NetworkType
    if !connected {
      type = .none
    } else if path.usesInterfaceType(.wifi) {
      type = .wifi
    } else if path.usesInterfaceType(.cellular) {
      type = .cellular
    } else if path.usesInterfaceType(.wiredEthernet) {
      type = .ethernet
    } else {
      type = .other
    }
    return NetworkInfo(isConnected: connected, type: type, isExpensive: path.isExpensive || path.isConstrained)
  }

  private func update(_ path: NWPath) {
    let next = Self.info(path)
    lock.lock()
    let changed =
      current.isConnected != next.isConnected || current.type != next.type || current.isExpensive != next.isExpensive
    current = next
    let receivers = Array(listeners.values)
    lock.unlock()
    guard changed else { return }
    for receiver in receivers { receiver(next) }
  }

  func state() -> NetworkInfo {
    lock.lock()
    defer { lock.unlock() }
    return current
  }

  func add(_ listener: @escaping (NetworkInfo) -> Void) -> UUID {
    let id = UUID()
    lock.lock()
    listeners[id] = listener
    lock.unlock()
    return id
  }

  func remove(_ id: UUID) {
    lock.lock()
    listeners.removeValue(forKey: id)
    lock.unlock()
  }
}

final class HybridNetworkMonitor: HybridNetworkMonitorSpec {
  /// Removes this runtime's listeners from the shared stores when the runtime releases this object.
  private let runtimeListeners = RuntimeListeners()

  func getState() throws -> NetworkInfo {
    NetworkStore.shared.state()
  }

  func addListener(listener: any Callback<(NetworkInfo), Void>) throws -> NetworkSubscription {
    // NWPathMonitor delivers on its own queue; callAndForget hops to the runtime's dispatcher.
    let id = NetworkStore.shared.add { info in listener.callAndForget(info) }
    // Also removed when the runtime that made this object closes, so a reload leaves no listener behind.
    let dispose = runtimeListeners.add { NetworkStore.shared.remove(id) }
    return NetworkSubscription(remove: .native { dispose() })
  }
}

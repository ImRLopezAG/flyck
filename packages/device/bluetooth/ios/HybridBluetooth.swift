internal import CoreBluetooth
internal import Foundation
internal import NitroModules

/// An error whose message starts with the code the JavaScript side reads.
private func failure(_ code: String, _ message: String) -> RuntimeError {
  RuntimeError("\(code): \(message)")
}

/// The Bluetooth base UUID's suffix: 16- and 32-bit UUIDs are short forms of 128-bit ones.
private let baseSuffix = "-0000-1000-8000-00805f9b34fb"

/// A UUID as JavaScript sees it: 128 bits, lower case. Core Bluetooth shortens base UUIDs.
private func fullUUID(_ uuid: CBUUID) -> String {
  let text = uuid.uuidString.lowercased()
  switch text.count {
  case 4: return "0000\(text)\(baseSuffix)"
  case 8: return "\(text)\(baseSuffix)"
  default: return text
  }
}

private func properties(_ value: CBCharacteristicProperties) -> [String] {
  var names: [String] = []
  if value.contains(.read) { names.append("read") }
  if value.contains(.write) { names.append("write") }
  if value.contains(.writeWithoutResponse) { names.append("writeWithoutResponse") }
  if value.contains(.notify) { names.append("notify") }
  if value.contains(.indicate) { names.append("indicate") }
  return names
}

private func bluetoothState(_ state: CBManagerState) -> BluetoothState {
  switch state {
  case .resetting: return .resetting
  case .unsupported: return .unsupported
  case .unauthorized: return .unauthorized
  case .poweredOff: return .poweredoff
  case .poweredOn: return .poweredon
  default: return .unknown
  }
}

/// Fails `body` with the error a state that can't run Bluetooth stands for, or nil when it can.
private func stateFailure(_ state: CBManagerState) -> RuntimeError? {
  switch state {
  case .poweredOn: return nil
  case .unsupported: return failure("unsupported", "This device has no Bluetooth LE.")
  case .unauthorized: return failure("permission-denied", "Bluetooth access is not allowed.")
  case .poweredOff: return failure("powered-off", "Bluetooth is turned off.")
  default: return failure("unsupported", "Bluetooth is not available right now.")
  }
}

/// A key for one characteristic of one peripheral.
private struct CharacteristicKey: Hashable {
  let peripheral: UUID
  let service: String
  let characteristic: String
}

/// One link to a peripheral and the operations waiting on it.
private final class Link {
  let peripheral: CBPeripheral
  var onDisconnect: ((String) -> Void)?
  var connecting: (any Promise<Void>)?
  var disconnecting: [any Promise<Void>] = []
  var discovering: [any Promise<[NativeService]>] = []
  var pendingServices = 0
  var reads: [CharacteristicKey: [any Promise<ArrayBuffer>]] = [:]
  var writes: [CharacteristicKey: [any Promise<Void>]] = [:]
  var notifyChanges: [CharacteristicKey: [any Promise<Void>]] = [:]
  var listeners: [CharacteristicKey: (ArrayBuffer) -> Void] = [:]
  var requestedDisconnect = false

  init(peripheral: CBPeripheral) {
    self.peripheral = peripheral
  }

  /// Rejects every waiting operation, as when the link drops.
  func failAll(_ error: RuntimeError) {
    connecting?.reject(error: error)
    connecting = nil
    for promise in discovering { promise.reject(error: error) }
    discovering = []
    for promises in reads.values { for promise in promises { promise.reject(error: error) } }
    reads = [:]
    for promises in writes.values { for promise in promises { promise.reject(error: error) } }
    writes = [:]
    for promises in notifyChanges.values { for promise in promises { promise.reject(error: error) } }
    notifyChanges = [:]
    listeners = [:]
    // A disconnect that was waiting is done: the link is down either way.
    for promise in disconnecting { promise.resolve() }
    disconnecting = []
  }
}

/// The Core Bluetooth delegate. Everything runs on the main queue.
private final class Central: NSObject, CBCentralManagerDelegate, CBPeripheralDelegate {
  private(set) var manager: CBCentralManager?
  var stateListeners: [Double: (BluetoothState) -> Void] = [:]
  var known: [UUID: CBPeripheral] = [:]
  var links: [UUID: Link] = [:]
  var onAdvertisement: ((NativeAdvertisement) -> Void)?
  var onScanError: ((String) -> Void)?
  /// Work waiting for the manager's first state.
  var scanGeneration = 0
  private var waiting: [(Result<CBCentralManager, RuntimeError>) -> Void] = []

  func cancelPending() {
    scanGeneration &+= 1
    let pending = waiting
    waiting = []
    for body in pending { body(.failure(failure("disconnected", "Bluetooth closed."))) }
  }

  /// The manager, created only once the app has Bluetooth access, since creating one prompts.
  func withManager(_ body: @escaping (Result<CBCentralManager, RuntimeError>) -> Void) {
    guard CBManager.authorization == .allowedAlways else {
      body(.failure(failure("permission-denied", "Bluetooth access is not allowed.")))
      return
    }
    let manager =
      self.manager
      ?? CBCentralManager(delegate: self, queue: .main, options: [CBCentralManagerOptionShowPowerAlertKey: false])
    self.manager = manager
    if manager.state == .unknown || manager.state == .resetting {
      waiting.append(body)
      return
    }
    body(.success(manager))
  }

  func centralManagerDidUpdateState(_ central: CBCentralManager) {
    let state = bluetoothState(central.state)
    for listener in stateListeners.values { listener(state) }
    if central.state != .unknown && central.state != .resetting {
      let ready = waiting
      waiting = []
      for body in ready { body(.success(central)) }
    }
    if central.state != .poweredOn {
      // Links and scans end with the radio; the system does not report each one.
      if let error = stateFailure(central.state) {
        onScanError?(error.description)
        onScanError = nil
        onAdvertisement = nil
        for (id, link) in links {
          link.failAll(failure("disconnected", "Bluetooth turned off."))
          link.onDisconnect?("Bluetooth turned off.")
          links[id] = nil
        }
      }
    }
  }

  func centralManager(
    _ central: CBCentralManager, didDiscover peripheral: CBPeripheral, advertisementData: [String: Any],
    rssi RSSI: NSNumber
  ) {
    known[peripheral.identifier] = peripheral
    let services = (advertisementData[CBAdvertisementDataServiceUUIDsKey] as? [CBUUID] ?? []).map(fullUUID)
    let manufacturer = advertisementData[CBAdvertisementDataManufacturerDataKey] as? Data
    let name = advertisementData[CBAdvertisementDataLocalNameKey] as? String ?? peripheral.name
    onAdvertisement?(
      NativeAdvertisement(
        id: peripheral.identifier.uuidString,
        name: name,
        rssi: RSSI.doubleValue,
        serviceUuids: services,
        manufacturerData: manufacturer.flatMap { try? ArrayBuffer.copy(data: $0) }
      ))
  }

  func centralManager(_ central: CBCentralManager, didConnect peripheral: CBPeripheral) {
    guard let link = links[peripheral.identifier] else { return }
    link.connecting?.resolve()
    link.connecting = nil
  }

  func centralManager(_ central: CBCentralManager, didFailToConnect peripheral: CBPeripheral, error: Error?) {
    guard let link = links.removeValue(forKey: peripheral.identifier) else { return }
    link.failAll(failure("gatt", error?.localizedDescription ?? "The connection failed."))
  }

  func centralManager(_ central: CBCentralManager, didDisconnectPeripheral peripheral: CBPeripheral, error: Error?) {
    guard let link = links.removeValue(forKey: peripheral.identifier) else { return }
    let message = link.requestedDisconnect ? "" : (error?.localizedDescription ?? "The peripheral disconnected.")
    link.failAll(failure("disconnected", message.isEmpty ? "Disconnected." : message))
    let callback = link.onDisconnect
    link.onDisconnect = nil
    callback?(message)
  }

  // MARK: Peripheral

  func peripheral(_ peripheral: CBPeripheral, didDiscoverServices error: Error?) {
    guard let link = links[peripheral.identifier] else { return }
    if let error {
      for promise in link.discovering { promise.reject(error: failure("gatt", error.localizedDescription)) }
      link.discovering = []
      return
    }
    let services = peripheral.services ?? []
    link.pendingServices = services.count
    if services.isEmpty { finishDiscovery(link) }
    for service in services { peripheral.discoverCharacteristics(nil, for: service) }
  }

  func peripheral(_ peripheral: CBPeripheral, didDiscoverCharacteristicsFor service: CBService, error: Error?) {
    guard let link = links[peripheral.identifier], link.pendingServices > 0 else { return }
    link.pendingServices -= 1
    if link.pendingServices == 0 { finishDiscovery(link) }
  }

  private func finishDiscovery(_ link: Link) {
    let services = (link.peripheral.services ?? []).map { service in
      NativeService(
        uuid: fullUUID(service.uuid),
        characteristics: (service.characteristics ?? []).map {
          NativeCharacteristic(uuid: fullUUID($0.uuid), properties: properties($0.properties))
        })
    }
    for promise in link.discovering { promise.resolve(result: services) }
    link.discovering = []
  }

  private func key(_ peripheral: CBPeripheral, _ characteristic: CBCharacteristic) -> CharacteristicKey? {
    guard let service = characteristic.service else { return nil }
    return CharacteristicKey(
      peripheral: peripheral.identifier, service: fullUUID(service.uuid), characteristic: fullUUID(characteristic.uuid))
  }

  func peripheral(_ peripheral: CBPeripheral, didUpdateValueFor characteristic: CBCharacteristic, error: Error?) {
    guard let link = links[peripheral.identifier], let key = key(peripheral, characteristic) else { return }
    // A read's answer and a notification arrive the same way: a waiting read takes it first.
    if var pending = link.reads[key], !pending.isEmpty {
      let promise = pending.removeFirst()
      link.reads[key] = pending.isEmpty ? nil : pending
      if let error { return promise.reject(error: failure("gatt", error.localizedDescription)) }
      do { promise.resolve(result: try ArrayBuffer.copy(data: characteristic.value ?? Data())) } catch {
        promise.reject(error: error)
      }
      return
    }
    guard error == nil, let listener = link.listeners[key],
      let value = try? ArrayBuffer.copy(data: characteristic.value ?? Data())
    else { return }
    listener(value)
  }

  func peripheral(_ peripheral: CBPeripheral, didWriteValueFor characteristic: CBCharacteristic, error: Error?) {
    guard let link = links[peripheral.identifier], let key = key(peripheral, characteristic),
      var pending = link.writes[key], !pending.isEmpty
    else { return }
    let promise = pending.removeFirst()
    link.writes[key] = pending.isEmpty ? nil : pending
    if let error { promise.reject(error: failure("gatt", error.localizedDescription)) } else { promise.resolve() }
  }

  func peripheral(
    _ peripheral: CBPeripheral, didUpdateNotificationStateFor characteristic: CBCharacteristic, error: Error?
  ) {
    guard let link = links[peripheral.identifier], let key = key(peripheral, characteristic),
      var pending = link.notifyChanges[key], !pending.isEmpty
    else { return }
    let promise = pending.removeFirst()
    link.notifyChanges[key] = pending.isEmpty ? nil : pending
    if let error {
      if characteristic.isNotifying == false { link.listeners[key] = nil }
      promise.reject(error: failure("gatt", error.localizedDescription))
    } else {
      promise.resolve()
    }
  }
}

/// Bluetooth LE central role through Core Bluetooth. The delegate and every manager call run on the
/// main queue; methods that JavaScript calls hop there.
final class HybridBluetooth: HybridBluetoothSpec {
  private let central = Central()
  private var nextListener: Double = 0

  deinit {
    let central = self.central
    DispatchQueue.main.async { Self.close(central) }
  }

  private static func onMain(_ body: @escaping () -> Void) {
    if Thread.isMainThread { body() } else { DispatchQueue.main.async(execute: body) }
  }

  func state() throws -> BluetoothState {
    #if targetEnvironment(simulator)
    return .unsupported
    #else
    // Reading the class property never prompts; only a manager instance does.
    switch CBManager.authorization {
    case .allowedAlways: break
    case .notDetermined, .denied, .restricted: return .unauthorized
    @unknown default: return .unauthorized
    }
    guard let manager = central.manager else {
      // Create the manager so its state is known for the next call and for listeners.
      Self.onMain { self.central.withManager { _ in } }
      return .unknown
    }
    return bluetoothState(manager.state)
    #endif
  }

  func addStateListener(listener: any Callback<(BluetoothState), Void>) throws -> Double {
    nextListener += 1
    let id = nextListener
    Self.onMain {
      self.central.stateListeners[id] = { listener.callAndForget($0) }
      if CBManager.authorization == .allowedAlways { self.central.withManager { _ in } }
    }
    return id
  }

  func removeStateListener(id: Double) throws {
    Self.onMain { self.central.stateListeners[id] = nil }
  }

  func startScan(
    options: NativeScanOptions, onAdvertisement: any Callback<(NativeAdvertisement), Void>,
    onError: any Callback<(String), Void>
  ) throws {
    let services = options.services.map { CBUUID(string: $0) }
    Self.onMain {
      self.central.scanGeneration &+= 1
      let generation = self.central.scanGeneration
      self.central.withManager { result in
        guard generation == self.central.scanGeneration else { return }
        switch result {
        case .failure(let error): onError.callAndForget(error.description)
        case .success(let manager):
          if let error = stateFailure(manager.state) { return onError.callAndForget(error.description) }
          if manager.isScanning { manager.stopScan() }
          self.central.onAdvertisement = { onAdvertisement.callAndForget($0) }
          self.central.onScanError = { onError.callAndForget($0) }
          manager.scanForPeripherals(
            withServices: services.isEmpty ? nil : services,
            options: [CBCentralManagerScanOptionAllowDuplicatesKey: options.allowDuplicates])
        }
      }
    }
  }

  func stopScan() throws {
    Self.onMain {
      self.central.scanGeneration &+= 1
      self.central.onAdvertisement = nil
      self.central.onScanError = nil
      if self.central.manager?.isScanning == true { self.central.manager?.stopScan() }
    }
  }

  /// The peripheral with `id`, from a scan or the system's memory.
  private func peripheral(_ manager: CBCentralManager, _ id: String) throws -> CBPeripheral {
    guard let uuid = UUID(uuidString: id) else { throw failure("not-found", "\(id) is not a peripheral id.") }
    if let known = central.known[uuid] { return known }
    if let remembered = manager.retrievePeripherals(withIdentifiers: [uuid]).first {
      central.known[uuid] = remembered
      return remembered
    }
    throw failure("not-found", "No peripheral \(id); scan for it first.")
  }

  func connect(id: String, timeoutMs: Double, onDisconnect: any Callback<(String), Void>) throws -> any Promise<Void> {
    let promise: any Promise<Void> = .pending()
    Self.onMain {
      self.central.withManager { result in
        do {
          let manager = try result.get()
          if let error = stateFailure(manager.state) { throw error }
          let peripheral = try self.peripheral(manager, id)
          if let link = self.central.links[peripheral.identifier] {
            if link.connecting != nil { throw failure("busy", "A connection to \(id) is already starting.") }
            link.onDisconnect = { onDisconnect.callAndForget($0) }
            return promise.resolve()
          }
          let link = Link(peripheral: peripheral)
          link.connecting = promise
          link.onDisconnect = { onDisconnect.callAndForget($0) }
          peripheral.delegate = self.central
          self.central.links[peripheral.identifier] = link
          manager.connect(peripheral, options: nil)
          DispatchQueue.main.asyncAfter(deadline: .now() + timeoutMs / 1000) { [weak link] in
            // Core Bluetooth never times a connection out by itself.
            guard let link, link.connecting != nil else { return }
            self.central.links[peripheral.identifier] = nil
            link.failAll(failure("timeout", "No connection to \(id) within \(Int(timeoutMs)) ms."))
            link.onDisconnect = nil
            manager.cancelPeripheralConnection(peripheral)
          }
        } catch {
          promise.reject(error: error)
        }
      }
    }
    return promise
  }

  func disconnect(id: String) throws -> any Promise<Void> {
    let promise: any Promise<Void> = .pending()
    Self.onMain {
      guard let uuid = UUID(uuidString: id), let link = self.central.links[uuid], let manager = self.central.manager
      else { return promise.resolve() }
      link.requestedDisconnect = true
      link.disconnecting.append(promise)
      manager.cancelPeripheralConnection(link.peripheral)
    }
    return promise
  }

  /// The connected link for `id`, or the `not-connected` error.
  private func link(_ id: String) throws -> Link {
    guard let uuid = UUID(uuidString: id), let link = central.links[uuid], link.connecting == nil,
      link.peripheral.state == .connected
    else { throw failure("not-connected", "\(id) is not connected.") }
    return link
  }

  private func characteristic(_ link: Link, _ service: String, _ characteristic: String) throws -> CBCharacteristic {
    guard let found = link.peripheral.services?.first(where: { fullUUID($0.uuid) == service }) else {
      throw failure("not-found", "No service \(service); call services() first.")
    }
    guard let match = found.characteristics?.first(where: { fullUUID($0.uuid) == characteristic }) else {
      throw failure("not-found", "No characteristic \(characteristic) in service \(service).")
    }
    return match
  }

  func discover(id: String) throws -> any Promise<[NativeService]> {
    let promise: any Promise<[NativeService]> = .pending()
    Self.onMain {
      do {
        let link = try self.link(id)
        link.discovering.append(promise)
        if link.discovering.count == 1 { link.peripheral.discoverServices(nil) }
      } catch {
        promise.reject(error: error)
      }
    }
    return promise
  }

  func read(id: String, service: String, characteristic: String) throws -> any Promise<ArrayBuffer> {
    let promise: any Promise<ArrayBuffer> = .pending()
    Self.onMain {
      do {
        let link = try self.link(id)
        let target = try self.characteristic(link, service, characteristic)
        let key = CharacteristicKey(peripheral: link.peripheral.identifier, service: service, characteristic: characteristic)
        link.reads[key, default: []].append(promise)
        link.peripheral.readValue(for: target)
      } catch {
        promise.reject(error: error)
      }
    }
    return promise
  }

  func write(id: String, service: String, characteristic: String, value: ArrayBuffer, withResponse: Bool) throws
    -> any Promise<Void>
  {
    // Copied now: the buffer belongs to JavaScript and may change after this call returns.
    let data = value.toData(copyIfNeeded: true)
    let promise: any Promise<Void> = .pending()
    Self.onMain {
      do {
        let link = try self.link(id)
        let target = try self.characteristic(link, service, characteristic)
        if withResponse {
          let key = CharacteristicKey(
            peripheral: link.peripheral.identifier, service: service, characteristic: characteristic)
          link.writes[key, default: []].append(promise)
          link.peripheral.writeValue(data, for: target, type: .withResponse)
        } else {
          guard link.peripheral.canSendWriteWithoutResponse else {
            throw failure("busy", "The peripheral's write queue is full; try again.")
          }
          link.peripheral.writeValue(data, for: target, type: .withoutResponse)
          promise.resolve()
        }
      } catch {
        promise.reject(error: error)
      }
    }
    return promise
  }

  func startNotifications(
    id: String, service: String, characteristic: String, onValue: any Callback<(ArrayBuffer), Void>
  ) throws -> any Promise<Void> {
    setNotify(true, id, service, characteristic) { onValue.callAndForget($0) }
  }

  func stopNotifications(id: String, service: String, characteristic: String) throws -> any Promise<Void> {
    setNotify(false, id, service, characteristic, nil)
  }

  private func setNotify(
    _ on: Bool, _ id: String, _ service: String, _ characteristic: String, _ listener: ((ArrayBuffer) -> Void)?
  ) -> any Promise<Void> {
    let promise: any Promise<Void> = .pending()
    Self.onMain {
      do {
        let link = try self.link(id)
        let target = try self.characteristic(link, service, characteristic)
        let key = CharacteristicKey(peripheral: link.peripheral.identifier, service: service, characteristic: characteristic)
        link.listeners[key] = listener
        link.notifyChanges[key, default: []].append(promise)
        link.peripheral.setNotifyValue(on, for: target)
      } catch {
        // Stopping on a link that is gone has nothing left to stop.
        if !on { return promise.resolve() }
        promise.reject(error: error)
      }
    }
    return promise
  }

  func closeAll() throws {
    let central = self.central
    Self.onMain { Self.close(central) }
  }

  private static func close(_ central: Central) {
    central.cancelPending()
    central.known = [:]
    central.onAdvertisement = nil
    central.onScanError = nil
    central.stateListeners = [:]
    if central.manager?.isScanning == true { central.manager?.stopScan() }
    for (_, link) in central.links {
      link.onDisconnect = nil
      link.failAll(failure("disconnected", "Bluetooth closed."))
      central.manager?.cancelPeripheralConnection(link.peripheral)
    }
    central.links = [:]
  }
}

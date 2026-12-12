internal import CoreLocation
internal import Foundation
internal import NitroModules

/// An error whose message starts with the code the JavaScript side reads.
private func failure(_ code: String, _ message: String) -> RuntimeError {
  RuntimeError("\(code): \(message)")
}

private func desiredAccuracy(_ accuracy: LocationAccuracy) -> CLLocationAccuracy {
  switch accuracy {
  case .lowest: return kCLLocationAccuracyThreeKilometers
  case .low: return kCLLocationAccuracyKilometer
  case .balanced: return kCLLocationAccuracyHundredMeters
  case .high: return kCLLocationAccuracyNearestTenMeters
  case .best: return kCLLocationAccuracyBest
  }
}

private func position(_ location: CLLocation) -> NativePosition {
  NativePosition(
    latitude: location.coordinate.latitude,
    longitude: location.coordinate.longitude,
    altitude: location.verticalAccuracy >= 0 ? location.altitude : nil,
    accuracy: max(0, location.horizontalAccuracy),
    altitudeAccuracy: location.verticalAccuracy >= 0 ? location.verticalAccuracy : nil,
    heading: location.course >= 0 ? location.course : nil,
    speed: location.speed >= 0 ? location.speed : nil,
    timestamp: location.timestamp.timeIntervalSince1970 * 1000
  )
}

private func isAuthorized(_ status: CLAuthorizationStatus) -> Bool {
  status == .authorizedWhenInUse || status == .authorizedAlways
}

/// The error for a failed request: no permission, no fix to be had, or anything else the system reports.
private func coded(_ error: Error) -> RuntimeError {
  if let clError = error as? CLError {
    switch clError.code {
    case .denied: return failure("permission-denied", "Location access is not allowed.")
    case .locationUnknown: return failure("unavailable", "No position is available right now.")
    default: break
    }
  }
  return failure("unavailable", error.localizedDescription)
}

/// One `requestLocation`: the first fix, an error, or the timeout settles it, once.
private final class OneShot: NSObject, CLLocationManagerDelegate {
  let manager = CLLocationManager()
  private var settle: ((Result<NativePosition, Error>) -> Void)?

  init(settle: @escaping (Result<NativePosition, Error>) -> Void) {
    self.settle = settle
    super.init()
    manager.delegate = self
  }

  func finish(_ result: Result<NativePosition, Error>) {
    guard let settle else { return }
    self.settle = nil
    manager.delegate = nil
    settle(result)
  }

  func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
    guard let last = locations.last else { return }
    finish(.success(position(last)))
  }

  func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
    // `locationUnknown` is transient: the manager keeps trying until the timeout.
    if (error as? CLError)?.code == .locationUnknown { return }
    finish(.failure(coded(error)))
  }
}

/// One watch: continuous updates, at most one per `minInterval`.
private final class Watch: NSObject, CLLocationManagerDelegate {
  let manager = CLLocationManager()
  private let minInterval: TimeInterval
  private let onPosition: (NativePosition) -> Void
  private let onError: (String) -> Void
  private var lastSent: Date?

  init(options: NativeWatchOptions, onPosition: @escaping (NativePosition) -> Void, onError: @escaping (String) -> Void) {
    minInterval = options.timeIntervalMs / 1000
    self.onPosition = onPosition
    self.onError = onError
    super.init()
    manager.delegate = self
    manager.desiredAccuracy = desiredAccuracy(options.accuracy)
    manager.distanceFilter = options.distanceInterval > 0 ? options.distanceInterval : kCLDistanceFilterNone
  }

  func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
    guard let last = locations.last else { return }
    if let lastSent, last.timestamp.timeIntervalSince(lastSent) < minInterval { return }
    lastSent = last.timestamp
    onPosition(position(last))
  }

  func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
    if (error as? CLError)?.code == .locationUnknown { return }
    onError(coded(error).description)
  }

  /// Location access taken away during a watch, in Settings or by the system, ends its updates.
  func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
    let status = manager.authorizationStatus
    if status == .denied || status == .restricted {
      onError(failure("permission-denied", "Location access was turned off.").description)
    }
  }
}

/// The device location through `CLLocationManager`. Managers are created and used on the main
/// thread, where Core Location delivers their callbacks.
final class HybridLocation: HybridLocationSpec {
  private var requests = Set<OneShot>()
  private var watches: [Double: Watch] = [:]
  private var nextWatch: Double = 0

  func lastKnown() throws -> NativePosition? {
    // Reading the cached location needs no delegate, so it is safe off the main thread, and a
    // synchronous hop to the main thread could deadlock while it waits on JavaScript.
    CLLocationManager().location.map(position)
  }

  func getCurrent(accuracy: LocationAccuracy, timeoutMs: Double) throws -> any Promise<NativePosition> {
    let promise: any Promise<NativePosition> = .pending()
    DispatchQueue.main.async {
      // Checked here because `locationServicesEnabled` blocks; the result is cached by the system.
      DispatchQueue.global(qos: .userInitiated).async {
        let enabled = CLLocationManager.locationServicesEnabled()
        DispatchQueue.main.async {
          guard enabled else {
            promise.reject(error: failure("unavailable", "Location services are turned off."))
            return
          }
          self.start(accuracy: accuracy, timeoutMs: timeoutMs, promise: promise)
        }
      }
    }
    return promise
  }

  private func start(accuracy: LocationAccuracy, timeoutMs: Double, promise: any Promise<NativePosition>) {
    var request: OneShot!
    request = OneShot { [weak self] result in
      self?.requests.remove(request)
      switch result {
      case .success(let value): promise.resolve(result: value)
      case .failure(let error): promise.reject(error: error)
      }
    }
    guard isAuthorized(request.manager.authorizationStatus) else {
      request.finish(.failure(failure("permission-denied", "Location access is not allowed.")))
      return
    }
    requests.insert(request)
    request.manager.desiredAccuracy = desiredAccuracy(accuracy)
    request.manager.requestLocation()
    DispatchQueue.main.asyncAfter(deadline: .now() + timeoutMs / 1000) { [weak request] in
      guard let request else { return }
      request.manager.stopUpdatingLocation()
      request.finish(.failure(failure("timeout", "No position within \(Int(timeoutMs)) ms.")))
    }
  }

  func watch(
    options: NativeWatchOptions, onPosition: any Callback<(NativePosition), Void>,
    onError: any Callback<(String), Void>
  ) throws -> Double {
    nextWatch += 1
    let id = nextWatch
    let begin = {
      let watch = Watch(
        options: options,
        onPosition: { onPosition.callAndForget($0) },
        onError: { onError.callAndForget($0) }
      )
      guard isAuthorized(watch.manager.authorizationStatus) else {
        onError.callAndForget(failure("permission-denied", "Location access is not allowed.").description)
        return
      }
      self.watches[id] = watch
      watch.manager.startUpdatingLocation()
    }
    if Thread.isMainThread { begin() } else { DispatchQueue.main.async(execute: begin) }
    return id
  }

  func clearWatch(id: Double) throws {
    let stop = {
      guard let watch = self.watches.removeValue(forKey: id) else { return }
      watch.manager.stopUpdatingLocation()
      watch.manager.delegate = nil
    }
    if Thread.isMainThread { stop() } else { DispatchQueue.main.async(execute: stop) }
  }
}

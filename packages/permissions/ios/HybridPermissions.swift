internal import Flyck
internal import AVFoundation
internal import Contacts
internal import CoreBluetooth
internal import CoreLocation
internal import Foundation
internal import NitroModules
internal import Photos
internal import UIKit
internal import UserNotifications

/// Asks for location access and waits for the answer. The system reports it through the delegate
/// only when the status changes, so a prompt that leaves it unchanged (keeping while-in-use when
/// always was asked) ends when the app becomes active again.
@MainActor
private final class LocationAuthorizer: NSObject, CLLocationManagerDelegate {
  static let shared = LocationAuthorizer()
  private static let alwaysAskedKey = "FlyckLocationAlwaysAsked"

  private let manager = CLLocationManager()
  private var continuation: CheckedContinuation<Void, Never>?
  private var initial: CLAuthorizationStatus = .notDetermined
  private var resigned = false
  private var observers: [NSObjectProtocol] = []

  override init() {
    super.init()
    manager.delegate = self
  }

  var status: CLAuthorizationStatus { manager.authorizationStatus }
  var isReducedAccuracy: Bool { manager.accuracyAuthorization == .reducedAccuracy }
  /// iOS shows the upgrade to always only once, so a later request has nothing left to ask.
  static var alwaysAsked: Bool { UserDefaults.standard.bool(forKey: alwaysAskedKey) }

  func request(always: Bool) async {
    guard continuation == nil else { return }
    if always { UserDefaults.standard.set(true, forKey: Self.alwaysAskedKey) }
    initial = manager.authorizationStatus
    resigned = false
    await withCheckedContinuation { (next: CheckedContinuation<Void, Never>) in
      continuation = next
      let center = NotificationCenter.default
      observers = [
        center.addObserver(forName: UIApplication.willResignActiveNotification, object: nil, queue: .main) { [weak self] _ in
          MainActor.assumeIsolated { self?.resigned = true }
        },
        center.addObserver(forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main) { [weak self] _ in
          MainActor.assumeIsolated { if self?.resigned == true { self?.finish() } }
        },
      ]
      if always { manager.requestAlwaysAuthorization() } else { manager.requestWhenInUseAuthorization() }
    }
  }

  private func finish() {
    for observer in observers { NotificationCenter.default.removeObserver(observer) }
    observers = []
    let next = continuation
    continuation = nil
    next?.resume()
  }

  nonisolated func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
    Task { @MainActor in
      if self.continuation != nil, manager.authorizationStatus != self.initial { self.finish() }
    }
  }
}

/// Asks for Bluetooth access. iOS shows the prompt the first time a central manager is created and
/// reports the answer through a state update, so the manager lives until that update arrives. The
/// power alert stays off: a radio that is off is the Bluetooth module's to report, not a prompt's.
@MainActor
private final class BluetoothAuthorizer: NSObject, CBCentralManagerDelegate {
  static let shared = BluetoothAuthorizer()

  private var manager: CBCentralManager?
  private var continuations: [CheckedContinuation<Void, Never>] = []

  func request() async {
    guard CBManager.authorization == .notDetermined else { return }
    await withCheckedContinuation { (next: CheckedContinuation<Void, Never>) in
      continuations.append(next)
      if manager == nil {
        manager = CBCentralManager(
          delegate: self, queue: .main, options: [CBCentralManagerOptionShowPowerAlertKey: false])
      }
    }
  }

  nonisolated func centralManagerDidUpdateState(_ central: CBCentralManager) {
    Task { @MainActor in
      // `.unknown` comes first while the system is still deciding; wait for an answer.
      guard CBManager.authorization != .notDetermined || central.state == .unsupported else { return }
      let waiting = self.continuations
      self.continuations = []
      self.manager?.delegate = nil
      self.manager = nil
      for continuation in waiting { continuation.resume() }
    }
  }
}

final class HybridPermissions: HybridPermissionsSpec {
  func check(name: PermissionName) throws -> any Promise<PermissionStatus> {
    .async { await Self.status(of: name) }
  }

  func request(name: PermissionName) throws -> any Promise<PermissionStatus> {
    .async {
      let current = await Self.status(of: name)
      guard current == .undetermined else { return current }
      switch name {
      case .camera: _ = await AVCaptureDevice.requestAccess(for: .video)
      case .microphone: await Self.requestMicrophone()
      case .photos: _ = await PHPhotoLibrary.requestAuthorization(for: .readWrite)
      case .contacts: _ = try? await CNContactStore().requestAccess(for: .contacts)
      case .location: await LocationAuthorizer.shared.request(always: false)
      case .locationalways: await LocationAuthorizer.shared.request(always: true)
      case .bluetooth: await BluetoothAuthorizer.shared.request()
      case .notifications:
        let options = Bundle.main.object(forInfoDictionaryKey: "FlyckNotifications") as? [String: Any]
        _ = try await PermissionRequests.notifications(provisional: options?["provisional"] as? Bool ?? false)
      }
      return await Self.status(of: name)
    }
  }

  func openSettings() throws -> any Promise<Void> {
    .async {
      await MainActor.run {
        if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
      }
    }
  }

  private static func requestMicrophone() async {
    if #available(iOS 17.0, *) {
      _ = await AVAudioApplication.requestRecordPermission()
    } else {
      _ = await withCheckedContinuation { (continuation: CheckedContinuation<Bool, Never>) in
        AVAudioSession.sharedInstance().requestRecordPermission { continuation.resume(returning: $0) }
      }
    }
  }

  /// iOS asks once: a refused or restricted permission is `blocked`, since only Settings changes it.
  private static func status(of name: PermissionName) async -> PermissionStatus {
    switch name {
    case .camera:
      switch AVCaptureDevice.authorizationStatus(for: .video) {
      case .notDetermined: return .undetermined
      case .authorized: return .granted
      default: return .blocked
      }
    case .microphone:
      if #available(iOS 17.0, *) {
        switch AVAudioApplication.shared.recordPermission {
        case .undetermined: return .undetermined
        case .granted: return .granted
        default: return .blocked
        }
      }
      switch AVAudioSession.sharedInstance().recordPermission {
      case .undetermined: return .undetermined
      case .granted: return .granted
      default: return .blocked
      }
    case .photos:
      switch PHPhotoLibrary.authorizationStatus(for: .readWrite) {
      case .notDetermined: return .undetermined
      case .authorized: return .granted
      case .limited: return .limited
      default: return .blocked
      }
    case .contacts:
      switch CNContactStore.authorizationStatus(for: .contacts) {
      case .notDetermined: return .undetermined
      case .authorized: return .granted
      default:
        // iOS 18 adds a limited status.
        if #available(iOS 18.0, *), CNContactStore.authorizationStatus(for: .contacts) == .limited { return .limited }
        return .blocked
      }
    case .location:
      return await MainActor.run {
        let location = LocationAuthorizer.shared
        switch location.status {
        case .notDetermined: return .undetermined
        case .authorizedAlways, .authorizedWhenInUse: return location.isReducedAccuracy ? .limited : .granted
        default: return .blocked
        }
      }
    case .locationalways:
      return await MainActor.run {
        switch LocationAuthorizer.shared.status {
        case .notDetermined: return .undetermined
        case .authorizedAlways: return .granted
        case .authorizedWhenInUse: return LocationAuthorizer.alwaysAsked ? .blocked : .undetermined
        default: return .blocked
        }
      }
    case .bluetooth:
      switch CBManager.authorization {
      case .notDetermined: return .undetermined
      case .allowedAlways: return .granted
      default: return .blocked
      }
    case .notifications:
      switch await UNUserNotificationCenter.current().notificationSettings().authorizationStatus {
      case .notDetermined: return .undetermined
      case .authorized, .provisional, .ephemeral: return .granted
      default: return .blocked
      }
    }
  }
}

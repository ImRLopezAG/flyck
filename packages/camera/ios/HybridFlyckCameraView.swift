internal import AVFoundation
internal import Foundation
internal import ImageIO
internal import NitroLayout
internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

/// Calls a JavaScript callback from a camera event, reporting what it throws.
private func report(_ call: () throws -> Void) {
  do { try call() } catch { UIErrorHandler.report(error) }
}

/// Photos go here, inside the app's caches directory. The previous launch's photos are deleted
/// before the first one of this launch, so they don't pile up; apps move a photo to keep it.
private let photoFolder: URL = {
  let caches = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
  let folder = caches.appendingPathComponent("flyck-camera", isDirectory: true)
  try? FileManager.default.removeItem(at: folder)
  return folder
}()

/// The capture orientation for the interface's, before iOS 17's rotation coordinator.
private func videoOrientation(_ window: UIWindow?) -> AVCaptureVideoOrientation {
  let interface = window?.windowScene?.interfaceOrientation ?? .portrait
  return AVCaptureVideoOrientation(rawValue: interface.rawValue) ?? .portrait
}

/// The view the preview layer fills.
final class CameraContainerView: UIView {
  let previewLayer = AVCaptureVideoPreviewLayer()
  var onWindowChange: (() -> Void)?

  override init(frame: CGRect) {
    super.init(frame: frame)
    backgroundColor = .black
    clipsToBounds = true
    previewLayer.videoGravity = .resizeAspectFill
    layer.addSublayer(previewLayer)
  }

  required init?(coder: NSCoder) {
    fatalError("init(coder:) has not been implemented")
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    previewLayer.frame = bounds
    // Rotating the interface lays the view out again. From iOS 17 a rotation coordinator turns the
    // preview instead.
    if #unavailable(iOS 17.0), let connection = previewLayer.connection, connection.isVideoOrientationSupported {
      connection.videoOrientation = videoOrientation(window)
    }
    CATransaction.commit()
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    onWindowChange?()
  }
}

/// Receives one photo, then calls back once with the file or the error.
private final class PhotoCapture: NSObject, AVCapturePhotoCaptureDelegate {
  private let callback: (Result<CameraPhoto, Error>) -> Void
  private let lock = NSLock()
  private var finished = false

  init(done: @escaping (Result<CameraPhoto, Error>) -> Void) {
    self.callback = done
  }

  /// Calls back the first time only.
  func done(_ result: Result<CameraPhoto, Error>) {
    lock.lock()
    let first = !finished
    finished = true
    lock.unlock()
    if first { callback(result) }
  }

  /// Every capture ends here, also one that failed before producing a photo.
  func photoOutput(
    _ output: AVCapturePhotoOutput, didFinishCaptureFor resolvedSettings: AVCaptureResolvedPhotoSettings, error: Error?
  ) {
    done(.failure(RuntimeError("camera: \(error?.localizedDescription ?? "the camera returned no photo.")")))
  }

  func photoOutput(_ output: AVCapturePhotoOutput, didFinishProcessingPhoto photo: AVCapturePhoto, error: Error?) {
    if let error { return done(.failure(RuntimeError("camera: \(error.localizedDescription)"))) }
    guard let data = photo.fileDataRepresentation() else {
      return done(.failure(RuntimeError("camera: the camera returned no photo.")))
    }
    do {
      try FileManager.default.createDirectory(at: photoFolder, withIntermediateDirectories: true)
      let url = photoFolder.appendingPathComponent("\(UUID().uuidString).jpg")
      try data.write(to: url, options: .atomic)
      var width = 0.0
      var height = 0.0
      if let source = CGImageSourceCreateWithData(data as CFData, nil),
        let properties = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any]
      {
        width = (properties[kCGImagePropertyPixelWidth] as? NSNumber)?.doubleValue ?? 0
        height = (properties[kCGImagePropertyPixelHeight] as? NSNumber)?.doubleValue ?? 0
        // The file stores the sensor's pixels with an EXIF orientation; report the upright size.
        if let orientation = (properties[kCGImagePropertyOrientation] as? NSNumber)?.intValue, orientation >= 5 {
          swap(&width, &height)
        }
      }
      done(.success(CameraPhoto(path: url.path, width: width, height: height)))
    } catch {
      done(.failure(error))
    }
  }
}

/// Hands barcodes from the capture session to the view.
private final class MetadataReceiver: NSObject, AVCaptureMetadataOutputObjectsDelegate {
  var onObjects: (([AVMetadataObject]) -> Void)?

  func metadataOutput(
    _ output: AVCaptureMetadataOutput, didOutput metadataObjects: [AVMetadataObject], from connection: AVCaptureConnection
  ) {
    onObjects?(metadataObjects)
  }
}

/// The camera preview, photos and live barcode scanning, with an `AVCaptureSession`.
final class HybridFlyckCameraView: HybridFlyckCameraViewSpec {
  typealias AllowedChildrenType = Never

  let layoutNode = LayoutNode()
  let view = CameraContainerView()
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  private let session = AVCaptureSession()
  /// Session work blocks, so it runs off the main thread, one step at a time.
  private let sessionQueue = DispatchQueue(label: "flyck.camera.session")
  private let photoOutput = AVCapturePhotoOutput()
  private let metadataOutput = AVCaptureMetadataOutput()
  private let metadataReceiver = MetadataReceiver()
  private var input: AVCaptureDeviceInput?
  private var captures: [Int64: PhotoCapture] = [:]
  private var observers: [NSObjectProtocol] = []
  private var needsUpdate = true
  private var waitingForPermission = false
  /// Whether the session runs for this view, as the main thread sees it: set once a start finishes,
  /// cleared as soon as a stop is asked for.
  private var running = false
  /// iOS 17's `AVCaptureDevice.RotationCoordinator`, which follows the device's orientation.
  private var rotationCoordinator: AnyObject?
  private var rotationObservation: NSKeyValueObservation?
  /// Bumped on every start and stop, so a start that finishes after a newer change does nothing.
  private var generation = 0

  var facing: CameraFacing = .back { didSet { if facing != oldValue { needsUpdate = true } } }
  var flash: CameraFlash = .off
  var active = true { didSet { if active != oldValue { needsUpdate = true } } }
  var barcodeTypes: [BarcodeType] = [] { didSet { if barcodeTypes != oldValue { needsUpdate = true } } }
  var onReady: (any Callback<(), Void>)?
  var onError: (any Callback<(String, String), Void>)?
  var onBarcodes: (any Callback<([ScannedBarcode]), Void>)?

  override init() throws {
    try super.init()
    view.previewLayer.session = session
    metadataOutput.setMetadataObjectsDelegate(metadataReceiver, queue: .main)
    metadataReceiver.onObjects = { [weak self] objects in self?.received(objects) }
    view.onWindowChange = { [weak self] in self?.update() }
    let center = NotificationCenter.default
    observers = [
      // Access granted in Settings or a prompt while the view waited: start now.
      center.addObserver(forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main) {
        [weak self] _ in
        guard let self, self.waitingForPermission else { return }
        self.update()
      },
      center.addObserver(forName: AVCaptureSession.runtimeErrorNotification, object: session, queue: .main) {
        [weak self] notification in
        guard let self else { return }
        let error = notification.userInfo?[AVCaptureSessionErrorKey] as? AVError
        self.running = false
        // The system's media services restarted: start again, as Apple's samples do.
        if error?.code == .mediaServicesWereReset { return self.update() }
        self.fail("camera", error?.localizedDescription ?? "The camera stopped.")
      },
      // Another app, a call or multitasking took the camera for a while; it runs again by itself.
      center.addObserver(forName: AVCaptureSession.interruptionEndedNotification, object: session, queue: .main) {
        [weak self] _ in
        guard let self, self.running else { return }
        report { try self.onReady?.callSync(()) }
      },
    ]
  }

  deinit {
    for observer in observers { NotificationCenter.default.removeObserver(observer) }
    let session = self.session
    sessionQueue.async { if session.isRunning { session.stopRunning() } }
  }

  func afterUpdate() throws {
    guard needsUpdate else { return }
    needsUpdate = false
    update()
  }

  private func fail(_ code: String, _ message: String) {
    report { try onError?.callSync((code, message)) }
  }

  /// Starts, reconfigures or stops the session to match the props and the window.
  private func update() {
    guard active, view.window != nil else { return stop() }
    // A missing camera comes first: asking for access to it would be pointless.
    guard let device = cameraDevice(facing) else {
      stop()
      return fail("unavailable", "This device has no \(facing == .front ? "front" : "back") camera.")
    }
    guard AVCaptureDevice.authorizationStatus(for: .video) == .authorized else {
      stop()
      if !waitingForPermission {
        waitingForPermission = true
        fail("permission", "Camera access isn't granted. Ask for it with permissions.request(\"camera\").")
      }
      return
    }
    waitingForPermission = false
    generation += 1
    let started = generation
    let types = barcodeTypes.map(metadataType)
    sessionQueue.async { [weak self] in
      guard let self else { return }
      do {
        try self.configure(device: device, types: types)
        if !self.session.isRunning { self.session.startRunning() }
        DispatchQueue.main.async {
          guard started == self.generation, self.session.isRunning else { return }
          self.running = true
          self.followRotation(of: device)
          report { try self.onReady?.callSync(()) }
        }
      } catch {
        DispatchQueue.main.async { self.fail("camera", error.localizedDescription) }
      }
    }
  }

  /// Runs on the session queue.
  private func configure(device: AVCaptureDevice, types: [AVMetadataObject.ObjectType]) throws {
    session.beginConfiguration()
    defer { session.commitConfiguration() }
    if session.canSetSessionPreset(.photo) { session.sessionPreset = .photo }
    if input?.device != device {
      if let input { session.removeInput(input) }
      input = nil
      let next = try AVCaptureDeviceInput(device: device)
      guard session.canAddInput(next) else { throw RuntimeError("The camera can't be used right now.") }
      session.addInput(next)
      input = next
    }
    if !session.outputs.contains(photoOutput), session.canAddOutput(photoOutput) { session.addOutput(photoOutput) }
    if !session.outputs.contains(metadataOutput), session.canAddOutput(metadataOutput) {
      session.addOutput(metadataOutput)
    }
    // The types the output can read depend on the input, so they are set once both are added.
    let available = Set(metadataOutput.availableMetadataObjectTypes)
    metadataOutput.metadataObjectTypes = types.filter { available.contains($0) }
  }

  /// From iOS 17, turns the preview with the device, and keeps the angle photos are taken at.
  private func followRotation(of device: AVCaptureDevice) {
    guard #available(iOS 17.0, *) else { return }
    if let current = rotationCoordinator as? AVCaptureDevice.RotationCoordinator, current.device == device { return }
    let coordinator = AVCaptureDevice.RotationCoordinator(device: device, previewLayer: view.previewLayer)
    rotationCoordinator = coordinator
    rotationObservation = coordinator.observe(\.videoRotationAngleForHorizonLevelPreview, options: [.initial, .new]) {
      [weak self] coordinator, _ in
      let angle = coordinator.videoRotationAngleForHorizonLevelPreview
      DispatchQueue.main.async {
        guard let connection = self?.view.previewLayer.connection, connection.isVideoRotationAngleSupported(angle)
        else { return }
        connection.videoRotationAngle = angle
      }
    }
  }

  private func stop() {
    generation += 1
    running = false
    let session = self.session
    sessionQueue.async { if session.isRunning { session.stopRunning() } }
  }

  private func received(_ objects: [AVMetadataObject]) {
    // Frames already on their way when the camera stopped.
    guard running else { return }
    let barcodes: [ScannedBarcode] = objects.compactMap { object in
      guard let code = view.previewLayer.transformedMetadataObject(for: object) as? AVMetadataMachineReadableCodeObject,
        let type = barcodeType(code.type), let data = code.stringValue
      else { return nil }
      let frame = code.bounds
      return ScannedBarcode(
        type: type, data: data, x: frame.minX, y: frame.minY, width: frame.width, height: frame.height)
    }
    guard !barcodes.isEmpty else { return }
    report { try onBarcodes?.callSync(barcodes) }
  }

  func takePhoto(quality: Double) throws -> any Promise<CameraPhoto> {
    let promise: any Promise<CameraPhoto> = .pending()
    guard running else {
      promise.reject(error: RuntimeError("camera: the camera isn't running."))
      return promise
    }
    let settings =
      photoOutput.availablePhotoCodecTypes.contains(.jpeg)
      ? AVCapturePhotoSettings(format: [
        AVVideoCodecKey: AVVideoCodecType.jpeg,
        AVVideoCompressionPropertiesKey: [AVVideoQualityKey: min(max(quality, 0), 1)],
      ])
      : AVCapturePhotoSettings()
    let mode: AVCaptureDevice.FlashMode =
      switch flash {
      case .off: .off
      case .on: .on
      case .auto: .auto
      }
    if photoOutput.supportedFlashModes.contains(mode) { settings.flashMode = mode }
    let id = settings.uniqueID
    let capture = PhotoCapture { [weak self] result in
      switch result {
      case .success(let photo): promise.resolve(result: photo)
      case .failure(let error): promise.reject(error: error)
      }
      DispatchQueue.main.async { self?.captures[id] = nil }
    }
    captures[id] = capture
    let output = photoOutput
    let session = self.session
    // The photo is stored as the sensor sees it, with an EXIF orientation that shows it upright the
    // way the device is held (before iOS 17, the way the interface is turned).
    var angle: CGFloat = 90
    if #available(iOS 17.0, *), let coordinator = rotationCoordinator as? AVCaptureDevice.RotationCoordinator {
      angle = coordinator.videoRotationAngleForHorizonLevelCapture
    }
    let orientation = videoOrientation(view.window)
    sessionQueue.async {
      // A stop or a failed reconfiguration queued before this leaves nothing to capture from, and
      // capturePhoto would raise.
      guard session.isRunning, let connection = output.connection(with: .video), connection.isActive,
        connection.isEnabled
      else {
        return capture.done(.failure(RuntimeError("camera: the camera isn't running.")))
      }
      if #available(iOS 17.0, *) {
        if connection.isVideoRotationAngleSupported(angle) { connection.videoRotationAngle = angle }
      } else if connection.isVideoOrientationSupported {
        connection.videoOrientation = orientation
      }
      output.capturePhoto(with: settings, delegate: capture)
    }
    return promise
  }
}

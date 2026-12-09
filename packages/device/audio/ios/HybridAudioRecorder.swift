internal import AVFoundation
internal import Foundation
internal import NitroModules

enum AudioError: LocalizedError {
  case permission
  case busy
  case notRecording
  case failed(String)

  var errorDescription: String? {
    switch self {
    case .permission:
      return "The microphone permission is not granted. Ask for it with @flyck/permissions first."
    case .busy: return "A recording is already in progress."
    case .notRecording: return "There is no recording to stop."
    case .failed(let message): return message
    }
  }
}

/// The shared audio session: one category for recording and playing voice notes, so a player and
/// a recorder in the same screen do not fight over it.
enum AudioSession {
  /// Where recordings start and stop and files open, so a slow audio device never blocks the JS thread.
  static let queue = DispatchQueue(label: "dev.flyck.audio")

  static func activate() throws {
    let session = AVAudioSession.sharedInstance()
    try session.setCategory(.playAndRecord, mode: .default, options: [.defaultToSpeaker, .allowBluetoothA2DP])
    try session.setActive(true)
  }

  static func deactivate() {
    try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
  }

  static var micGranted: Bool {
    if #available(iOS 17.0, *) {
      return AVAudioApplication.shared.recordPermission == .granted
    }
    return AVAudioSession.sharedInstance().recordPermission == .granted
  }

  /// Calls `onBegan` when the system takes the audio session, such as for a phone call.
  static func observeInterruptions(_ onBegan: @escaping () -> Void) -> NSObjectProtocol {
    NotificationCenter.default.addObserver(
      forName: AVAudioSession.interruptionNotification, object: AVAudioSession.sharedInstance(), queue: .main
    ) { note in
      guard let raw = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt,
        AVAudioSession.InterruptionType(rawValue: raw) == .began
      else { return }
      onBegan()
    }
  }
}

/// `AVAudioRecorder` writing AAC to an `.m4a` file in Application Support, with metering on.
final class HybridAudioRecorder: HybridAudioRecorderSpec {
  private var recorder: AVAudioRecorder?
  private var current: NativeRecorderState = .idle
  private var interruptionCount = 0
  private var observer: NSObjectProtocol?

  deinit {
    if let observer { NotificationCenter.default.removeObserver(observer) }
    recorder?.stop()
  }

  func start(options: NativeRecordOptions) throws -> any Promise<String> {
    let promise = Promise_swift__String.pending()
    // Off the JS thread: starting the input can block while the system brings the microphone up.
    AudioSession.queue.async {
      do { promise.resolve(result: try self.startNow(options)); } catch { promise.reject(error: error) }
    }
    return promise
  }

  private func startNow(_ options: NativeRecordOptions) throws -> String {
    do {
      guard AudioSession.micGranted else { throw AudioError.permission }
      guard self.recorder == nil else { throw AudioError.busy }
      try AudioSession.activate()
      let folder = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        .appendingPathComponent("flyck-audio", isDirectory: true)
      try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
      let url = folder.appendingPathComponent("voice-\(UUID().uuidString).m4a")
      let settings: [String: Any] = [
        AVFormatIDKey: Int(kAudioFormatMPEG4AAC),
        AVSampleRateKey: options.sampleRate,
        AVNumberOfChannelsKey: Int(options.channels),
        AVEncoderBitRateKey: Int(options.bitRate),
        AVEncoderAudioQualityKey: AVAudioQuality.high.rawValue,
      ]
      let recorder = try AVAudioRecorder(url: url, settings: settings)
      recorder.isMeteringEnabled = true
      guard recorder.record() else { throw AudioError.failed("The recorder could not start.") }
      self.recorder = recorder
      self.current = .recording
      self.interruptionCount = 0
      if self.observer == nil {
        self.observer = AudioSession.observeInterruptions { [weak self] in
          guard let self, self.current == .recording else { return }
          self.recorder?.pause()
          self.current = .interrupted
          self.interruptionCount += 1
        }
      }
      return url.absoluteString
    }
  }

  func pause() throws {
    guard current == .recording, let recorder else { return }
    recorder.pause()
    current = .paused
  }

  func resume() throws {
    guard current == .paused || current == .interrupted, let recorder else { return }
    try AudioSession.activate()
    guard recorder.record() else { throw AudioError.failed("The recorder could not resume.") }
    current = .recording
  }

  func stop() throws -> any Promise<NativeRecording> {
    let promise = Promise___FlyckAudio__NativeRecording.pending()
    // Off the JS thread: starting the input can block while the system brings the microphone up.
    AudioSession.queue.async {
      do { promise.resolve(result: try self.stopNow()) } catch { promise.reject(error: error) }
    }
    return promise
  }

  private func stopNow() throws -> NativeRecording {
    do {
      guard let recorder = self.recorder else { throw AudioError.notRecording }
      let duration = recorder.currentTime * 1000
      recorder.stop()
      self.recorder = nil
      self.current = .idle
      AudioSession.deactivate()
      let url = recorder.url
      let size = (try? FileManager.default.attributesOfItem(atPath: url.path)[.size] as? NSNumber)?.doubleValue ?? 0
      return NativeRecording(uri: url.absoluteString, durationMs: duration, size: size, mimeType: "audio/mp4")
    }
  }

  func cancel() throws {
    guard let recorder else { return }
    recorder.stop()
    recorder.deleteRecording()
    self.recorder = nil
    current = .idle
    AudioSession.deactivate()
  }

  func state() throws -> NativeRecorderState { current }

  func durationMs() throws -> Double { (recorder?.currentTime ?? 0) * 1000 }

  func level() throws -> Double {
    guard let recorder, current == .recording else { return 0 }
    recorder.updateMeters()
    // Average power is -160 dB (silence) to 0 dB; speech sits roughly in the top 50 dB.
    let power = Double(recorder.averagePower(forChannel: 0))
    return min(1, max(0, (power + 50) / 50))
  }

  func interruptions() throws -> Double { Double(interruptionCount) }

  func discard(uri: String) throws {
    guard let url = URL(string: uri), url.isFileURL else { return }
    try? FileManager.default.removeItem(at: url)
  }
}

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
///
/// Every recorder and player keeps its state on `queue` alone: slow work (starting the input,
/// opening a file) runs there asynchronously, and JS calls, delegate callbacks and interruption
/// notifications hop onto it, so no state is touched from two threads at once.
enum AudioSession {
  private static let key = DispatchSpecificKey<Bool>()
  /// The one serial queue that owns all recorder, player and session state.
  static let queue: DispatchQueue = {
    let queue = DispatchQueue(label: "dev.flyck.audio")
    queue.setSpecific(key: key, value: true)
    return queue
  }()
  /// The recorders and players using the session now; only read and written on `queue`.
  nonisolated(unsafe) private static var users = Set<ObjectIdentifier>()
  /// The recorders among `users`, which need the microphone whatever a player asks for.
  nonisolated(unsafe) private static var recorders = Set<ObjectIdentifier>()

  /// What an owner uses the session for. A recorder, or a voice note that ducks under one, needs
  /// `.playAndRecord`; a player opted in to background playback gets `.playback`, which owns the
  /// lock screen's Now Playing controls, unless a recorder holds the session.
  enum Use {
    case record
    case voice
    case background
  }

  /// Runs `work` on the queue and waits for it; runs it in place when already on the queue.
  static func sync<T>(_ work: () throws -> T) rethrows -> T {
    if DispatchQueue.getSpecific(key: key) == true { return try work() }
    return try queue.sync(execute: work)
  }

  /// Activates the session for `owner`. Call on `queue`.
  static func acquire(_ owner: ObjectIdentifier, use: Use = .voice) throws {
    let session = AVAudioSession.sharedInstance()
    if use == .background && recorders.subtracting([owner]).isEmpty {
      try session.setCategory(.playback, mode: .spokenAudio, options: [])
    } else {
      try session.setCategory(.playAndRecord, mode: .default, options: [.defaultToSpeaker, .allowBluetoothA2DP])
    }
    try session.setActive(true)
    users.insert(owner)
    if use == .record { recorders.insert(owner) }
  }

  /// Whether the app declares the `audio` background mode, which background playback needs.
  static var backgroundModeDeclared: Bool {
    (Bundle.main.object(forInfoDictionaryKey: "UIBackgroundModes") as? [String])?.contains("audio") == true
  }

  /// `owner` is done with the session; the last one out deactivates it, so other apps' audio
  /// resumes. Call on `queue`.
  static func release(_ owner: ObjectIdentifier) {
    recorders.remove(owner)
    guard users.remove(owner) != nil, users.isEmpty else { return }
    try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
  }

  static var micGranted: Bool {
    if #available(iOS 17.0, *) {
      return AVAudioApplication.shared.recordPermission == .granted
    }
    return AVAudioSession.sharedInstance().recordPermission == .granted
  }

  /// Calls `onBegan` on `queue` when the system takes the audio session, such as for a phone call.
  static func observeInterruptions(_ onBegan: @escaping () -> Void) -> NSObjectProtocol {
    NotificationCenter.default.addObserver(
      forName: AVAudioSession.interruptionNotification, object: AVAudioSession.sharedInstance(), queue: nil
    ) { note in
      guard let raw = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt,
        AVAudioSession.InterruptionType(rawValue: raw) == .began
      else { return }
      queue.async(execute: onBegan)
    }
  }
}

/// `AVAudioRecorder` writing AAC to an `.m4a` file in Application Support, with metering on.
/// All its state lives on `AudioSession.queue`.
final class HybridAudioRecorder: HybridAudioRecorderSpec {
  private var recorder: AVAudioRecorder?
  private var current: NativeRecorderState = .idle
  private var interruptionCount = 0
  private var observer: NSObjectProtocol?
  private var id: ObjectIdentifier { ObjectIdentifier(self) }

  deinit {
    if let observer { NotificationCenter.default.removeObserver(observer) }
    let recorder = recorder
    let id = ObjectIdentifier(self)
    AudioSession.queue.async {
      recorder?.stop()
      AudioSession.release(id)
    }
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
    guard AudioSession.micGranted else { throw AudioError.permission }
    guard recorder == nil else { throw AudioError.busy }
    try AudioSession.acquire(id, use: .record)
    do {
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
      current = .recording
      interruptionCount = 0
      if observer == nil {
        observer = AudioSession.observeInterruptions { [weak self] in
          guard let self, self.current == .recording else { return }
          self.recorder?.pause()
          self.current = .interrupted
          self.interruptionCount += 1
        }
      }
      return url.absoluteString
    } catch {
      AudioSession.release(id)
      throw error
    }
  }

  func pause() throws {
    AudioSession.sync {
      guard current == .recording, let recorder else { return }
      recorder.pause()
      current = .paused
    }
  }

  func resume() throws {
    try AudioSession.sync {
      guard current == .paused || current == .interrupted, let recorder else { return }
      try AudioSession.acquire(id, use: .record)
      guard recorder.record() else { throw AudioError.failed("The recorder could not resume.") }
      current = .recording
    }
  }

  func stop() throws -> any Promise<NativeRecording> {
    let promise = Promise___FlyckAudio__NativeRecording.pending()
    // Off the JS thread: finishing the file can take a moment.
    AudioSession.queue.async {
      do { promise.resolve(result: try self.stopNow()) } catch { promise.reject(error: error) }
    }
    return promise
  }

  private func stopNow() throws -> NativeRecording {
    guard let recorder else { throw AudioError.notRecording }
    let duration = recorder.currentTime * 1000
    recorder.stop()
    self.recorder = nil
    current = .idle
    AudioSession.release(id)
    let url = recorder.url
    let size = (try? FileManager.default.attributesOfItem(atPath: url.path)[.size] as? NSNumber)?.doubleValue ?? 0
    return NativeRecording(uri: url.absoluteString, durationMs: duration, size: size, mimeType: "audio/mp4")
  }

  func cancel() throws {
    AudioSession.sync {
      guard let recorder else { return }
      recorder.stop()
      recorder.deleteRecording()
      self.recorder = nil
      current = .idle
      AudioSession.release(id)
    }
  }

  func state() throws -> NativeRecorderState { AudioSession.sync { current } }

  func durationMs() throws -> Double { AudioSession.sync { (recorder?.currentTime ?? 0) * 1000 } }

  func level() throws -> Double {
    AudioSession.sync {
      guard let recorder, current == .recording else { return 0 }
      recorder.updateMeters()
      // Average power is -160 dB (silence) to 0 dB; speech sits roughly in the top 50 dB.
      let power = Double(recorder.averagePower(forChannel: 0))
      return min(1, max(0, (power + 50) / 50))
    }
  }

  func interruptions() throws -> Double { AudioSession.sync { Double(interruptionCount) } }

  func discard(uri: String) throws {
    guard let url = URL(string: uri), url.isFileURL else { return }
    try? FileManager.default.removeItem(at: url)
  }
}

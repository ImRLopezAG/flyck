internal import AVFoundation
internal import Foundation
internal import NitroModules

/// Tells the player when the file played to its end.
private final class PlayerDelegate: NSObject, AVAudioPlayerDelegate {
  var onEnd: (() -> Void)?
  func audioPlayerDidFinishPlaying(_ player: AVAudioPlayer, successfully flag: Bool) {
    AudioSession.queue.async { self.onEnd?() }
  }
}

/// `AVAudioPlayer` for a local file, with seeking and the session's interruptions. All its state
/// lives on `AudioSession.queue`. It holds the audio session only while playing, and gives it back
/// (letting other apps' audio resume) when playback pauses, ends, is interrupted or unloads.
final class HybridAudioPlayer: HybridAudioPlayerSpec {
  private var player: AVAudioPlayer?
  private var current: NativePlayerState = .idle
  private let delegate = PlayerDelegate()
  private var observer: NSObjectProtocol?
  private var id: ObjectIdentifier { ObjectIdentifier(self) }

  deinit {
    if let observer { NotificationCenter.default.removeObserver(observer) }
    let player = player
    let id = ObjectIdentifier(self)
    AudioSession.queue.async {
      player?.stop()
      AudioSession.release(id)
    }
  }

  func load(uri: String) throws -> any Promise<Double> {
    let promise = Promise_double.pending()
    // Off the JS thread: opening the file can take a moment.
    AudioSession.queue.async {
      do { promise.resolve(result: try self.loadNow(uri)) } catch { promise.reject(error: error) }
    }
    return promise
  }

  private func loadNow(_ uri: String) throws -> Double {
    guard let url = URL(string: uri), url.isFileURL else { throw AudioError.failed("Not a file URL: \(uri)") }
    player?.stop()
    AudioSession.release(id)
    let player = try AVAudioPlayer(contentsOf: url)
    delegate.onEnd = { [weak self] in
      guard let self else { return }
      self.current = .ended
      AudioSession.release(self.id)
    }
    player.delegate = delegate
    player.prepareToPlay()
    self.player = player
    current = .paused
    if observer == nil {
      observer = AudioSession.observeInterruptions { [weak self] in
        guard let self, self.current == .playing else { return }
        self.player?.pause()
        self.current = .interrupted
        AudioSession.release(self.id)
      }
    }
    return player.duration * 1000
  }

  func play() throws {
    try AudioSession.sync {
      guard let player else { return }
      try AudioSession.acquire(id)
      if current == .ended { player.currentTime = 0 }
      player.play()
      current = .playing
    }
  }

  func pause() throws {
    AudioSession.sync {
      guard let player, current == .playing else { return }
      player.pause()
      current = .paused
      AudioSession.release(id)
    }
  }

  func seek(positionMs: Double) throws {
    AudioSession.sync {
      guard let player else { return }
      player.currentTime = min(max(0, positionMs / 1000), player.duration)
      if current == .ended { current = .paused }
    }
  }

  func unload() throws {
    AudioSession.sync {
      player?.stop()
      player = nil
      current = .idle
      AudioSession.release(id)
    }
  }

  func state() throws -> NativePlayerState { AudioSession.sync { current } }

  func positionMs() throws -> Double {
    AudioSession.sync {
      guard let player else { return 0 }
      return current == .ended ? player.duration * 1000 : player.currentTime * 1000
    }
  }

  func durationMs() throws -> Double { AudioSession.sync { (player?.duration ?? 0) * 1000 } }
}

internal import AVFoundation
internal import Foundation
internal import NitroModules

/// Tells the player when the file played to its end.
private final class PlayerDelegate: NSObject, AVAudioPlayerDelegate {
  var onEnd: (() -> Void)?
  func audioPlayerDidFinishPlaying(_ player: AVAudioPlayer, successfully flag: Bool) { onEnd?() }
}

/// `AVAudioPlayer` for a local file, with seeking and the session's interruptions.
final class HybridAudioPlayer: HybridAudioPlayerSpec {
  private var player: AVAudioPlayer?
  private var current: NativePlayerState = .idle
  private let delegate = PlayerDelegate()
  private var observer: NSObjectProtocol?

  deinit {
    if let observer { NotificationCenter.default.removeObserver(observer) }
    player?.stop()
  }

  func load(uri: String) throws -> any Promise<Double> {
    let promise = Promise_double.pending()
    // Off the JS thread: starting the input can block while the system brings the microphone up.
    AudioSession.queue.async {
      do { promise.resolve(result: try self.loadNow(uri)) } catch { promise.reject(error: error) }
    }
    return promise
  }

  private func loadNow(_ uri: String) throws -> Double {
    do {
      guard let url = URL(string: uri), url.isFileURL else { throw AudioError.failed("Not a file URL: \(uri)") }
      self.player?.stop()
      let player = try AVAudioPlayer(contentsOf: url)
      self.delegate.onEnd = { [weak self] in self?.current = .ended }
      player.delegate = self.delegate
      player.prepareToPlay()
      self.player = player
      self.current = .paused
      if self.observer == nil {
        self.observer = AudioSession.observeInterruptions { [weak self] in
          guard let self, self.current == .playing else { return }
          self.player?.pause()
          self.current = .interrupted
        }
      }
      return player.duration * 1000
    }
  }

  func play() throws {
    guard let player else { return }
    try AudioSession.activate()
    if current == .ended { player.currentTime = 0 }
    player.play()
    current = .playing
  }

  func pause() throws {
    guard let player, current == .playing else { return }
    player.pause()
    current = .paused
  }

  func seek(positionMs: Double) throws {
    guard let player else { return }
    player.currentTime = min(max(0, positionMs / 1000), player.duration)
    if current == .ended { current = .paused }
  }

  func unload() throws {
    player?.stop()
    player = nil
    current = .idle
  }

  func state() throws -> NativePlayerState { current }

  func positionMs() throws -> Double {
    guard let player else { return 0 }
    return current == .ended ? player.duration * 1000 : player.currentTime * 1000
  }

  func durationMs() throws -> Double { (player?.duration ?? 0) * 1000 }
}

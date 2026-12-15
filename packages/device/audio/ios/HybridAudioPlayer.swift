internal import AVFoundation
internal import Foundation
internal import MediaPlayer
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
///
/// With `enableBackground` it plays in the `.playback` category, so it goes on with the screen
/// locked or the app in the background (given the `audio` background mode), and owns the Now
/// Playing controls once it plays. It then keeps the session through a pause, so the lock screen's
/// play button can resume it, and gives it back on `disableBackground()`, unload or teardown.
final class HybridAudioPlayer: HybridAudioPlayerSpec {
  private var player: AVAudioPlayer?
  private var current: NativePlayerState = .idle
  private let delegate = PlayerDelegate()
  private var observer: NSObjectProtocol?
  private var id: ObjectIdentifier { ObjectIdentifier(self) }
  /// What the system controls show; nil while background playback is off.
  private var nowPlaying: NativeNowPlaying?
  private var skipInterval: Double = 15

  var onRemoteCommand: (any Callback<(NativeRemoteCommand, Double), Void>)?

  deinit {
    if let observer { NotificationCenter.default.removeObserver(observer) }
    let player = player
    let id = ObjectIdentifier(self)
    AudioSession.queue.async {
      player?.stop()
      AudioSession.release(id)
      NowPlaying.resignIfOrphaned()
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
      self.publish()
      if self.nowPlaying == nil { AudioSession.release(self.id) }
    }
    player.delegate = delegate
    player.prepareToPlay()
    self.player = player
    current = .paused
    publish()
    if observer == nil {
      observer = AudioSession.observeInterruptions { [weak self] in
        guard let self, self.current == .playing else { return }
        self.player?.pause()
        self.current = .interrupted
        self.publish()
        AudioSession.release(self.id)
      }
    }
    return player.duration * 1000
  }

  func play() throws {
    try AudioSession.sync { try playNow() }
  }

  private func playNow() throws {
    guard let player else { return }
    try AudioSession.acquire(id, use: nowPlaying == nil ? .voice : .background)
    if current == .ended { player.currentTime = 0 }
    player.play()
    current = .playing
    if nowPlaying != nil { NowPlaying.claim(self, skipInterval: skipInterval) }
    publish()
  }

  func pause() throws {
    AudioSession.sync { pauseNow() }
  }

  private func pauseNow() {
    guard let player, current == .playing else { return }
    player.pause()
    current = .paused
    publish()
    // A background player keeps the session, so the lock screen can resume it.
    if nowPlaying == nil { AudioSession.release(id) }
  }

  func seek(positionMs: Double) throws {
    AudioSession.sync { seekNow(positionMs) }
  }

  private func seekNow(_ positionMs: Double) {
    guard let player else { return }
    player.currentTime = min(max(0, positionMs / 1000), player.duration)
    if current == .ended { current = .paused }
    publish()
  }

  func unload() throws {
    AudioSession.sync {
      player?.stop()
      player = nil
      current = .idle
      endBackground()
      AudioSession.release(id)
    }
  }

  func backgroundSupport() throws -> NativeBackgroundSupport {
    AudioSession.backgroundModeDeclared ? .available : .notconfigured
  }

  func enableBackground(nowPlaying: NativeNowPlaying, skipIntervalMs: Double) throws -> NativeBackgroundSupport {
    let support = try backgroundSupport()
    guard support == .available else { return support }
    try AudioSession.sync {
      let wasOff = self.nowPlaying == nil
      self.nowPlaying = nowPlaying
      skipInterval = max(1, skipIntervalMs / 1000)
      if current == .playing {
        // Move the live session to the background category and take the controls now.
        if wasOff { try AudioSession.acquire(id, use: .background) }
        NowPlaying.claim(self, skipInterval: skipInterval)
      }
      publish()
    }
    return support
  }

  func disableBackground() throws {
    try AudioSession.sync {
      guard nowPlaying != nil else { return }
      endBackground()
      if current == .playing {
        try AudioSession.acquire(id, use: .voice)
      } else {
        AudioSession.release(id)
      }
    }
  }

  /// Background playback off and the controls down. Call on `AudioSession.queue`.
  private func endBackground() {
    guard nowPlaying != nil else { return }
    nowPlaying = nil
    NowPlaying.resign(self)
  }

  /// Applies a system control and tells JavaScript. `nil` toggles. Call on `AudioSession.queue`.
  func remote(_ command: NativeRemoteCommand?, seconds: Double) -> Bool {
    guard let player, nowPlaying != nil else { return false }
    let applied: NativeRemoteCommand
    switch command ?? (current == .playing ? .pause : .play) {
    case .play:
      guard (try? playNow()) != nil else { return false }
      applied = .play
    case .pause:
      pauseNow()
      applied = .pause
    case .seek:
      seekNow(seconds * 1000)
      applied = .seek
    case .skipforward:
      seekNow((player.currentTime + skipInterval) * 1000)
      applied = .skipforward
    case .skipbackward:
      seekNow((player.currentTime - skipInterval) * 1000)
      applied = .skipbackward
    }
    onRemoteCommand?.callAndForget((applied, positionNow()))
    return true
  }

  /// Updates the Now Playing card with the title, position and rate. Call on `AudioSession.queue`.
  private func publish() {
    guard let nowPlaying, let player, NowPlaying.owns(self) else { return }
    var info: [String: Any] = [
      MPMediaItemPropertyPlaybackDuration: player.duration,
      MPNowPlayingInfoPropertyElapsedPlaybackTime: positionNow() / 1000,
      MPNowPlayingInfoPropertyPlaybackRate: current == .playing ? 1.0 : 0.0,
      MPNowPlayingInfoPropertyMediaType: MPNowPlayingInfoMediaType.audio.rawValue,
    ]
    if !nowPlaying.title.isEmpty { info[MPMediaItemPropertyTitle] = nowPlaying.title }
    if !nowPlaying.artist.isEmpty { info[MPMediaItemPropertyArtist] = nowPlaying.artist }
    if !nowPlaying.album.isEmpty { info[MPMediaItemPropertyAlbumTitle] = nowPlaying.album }
    NowPlaying.show(self, info: info, playing: current == .playing)
  }

  private func positionNow() -> Double {
    guard let player else { return 0 }
    return current == .ended ? player.duration * 1000 : player.currentTime * 1000
  }

  func state() throws -> NativePlayerState { AudioSession.sync { current } }

  func positionMs() throws -> Double { AudioSession.sync { positionNow() } }

  func durationMs() throws -> Double { AudioSession.sync { (player?.duration ?? 0) * 1000 } }
}

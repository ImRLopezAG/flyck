internal import Foundation
internal import MediaPlayer

/// The lock screen, Control Center, headset and car controls, driven by one player at a time: the
/// last background-enabled player that played. The owner is read and written on
/// `AudioSession.queue`; `MPRemoteCommandCenter` targets and `MPNowPlayingInfoCenter` are touched
/// on the main thread, where the system calls the handlers.
enum NowPlaying {
  nonisolated(unsafe) private static weak var owner: HybridAudioPlayer?
  /// The registered targets, so they can be removed; main thread only.
  nonisolated(unsafe) private static var targets: [(MPRemoteCommand, Any)] = []

  /// Hands the controls to `player`. Call on `AudioSession.queue`.
  static func claim(_ player: HybridAudioPlayer, skipInterval: Double) {
    let changed = owner !== player
    owner = player
    DispatchQueue.main.async {
      let center = MPRemoteCommandCenter.shared()
      center.skipForwardCommand.preferredIntervals = [NSNumber(value: skipInterval)]
      center.skipBackwardCommand.preferredIntervals = [NSNumber(value: skipInterval)]
      guard changed || targets.isEmpty else { return }
      removeTargets()
      let handlers: [(MPRemoteCommand, (MPRemoteCommandEvent) -> MPRemoteCommandHandlerStatus)] = [
        (center.playCommand, { _ in send(.play) }),
        (center.pauseCommand, { _ in send(.pause) }),
        (center.togglePlayPauseCommand, { _ in send(nil) }),
        (center.skipForwardCommand, { _ in send(.skipforward) }),
        (center.skipBackwardCommand, { _ in send(.skipbackward) }),
        (
          center.changePlaybackPositionCommand,
          { event in
            guard let event = event as? MPChangePlaybackPositionCommandEvent else { return .commandFailed }
            return send(.seek, seconds: event.positionTime)
          }
        ),
      ]
      for (command, handler) in handlers {
        command.isEnabled = true
        targets.append((command, command.addTarget(handler: handler)))
      }
    }
  }

  /// Takes the controls and the Now Playing card down if `player` owns them. Call on `AudioSession.queue`.
  static func resign(_ player: HybridAudioPlayer) {
    guard owner === player || owner == nil else { return }
    owner = nil
    DispatchQueue.main.async {
      removeTargets()
      MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
      MPNowPlayingInfoCenter.default().playbackState = .stopped
    }
  }

  /// The owner's deinit: it can't be compared any more, so clear the controls when nobody owns them.
  static func resignIfOrphaned() {
    guard owner == nil else { return }
    DispatchQueue.main.async {
      removeTargets()
      MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
    }
  }

  /// Shows `info` for `player` if it owns the controls. Call on `AudioSession.queue`.
  static func show(_ player: HybridAudioPlayer, info: [String: Any], playing: Bool) {
    guard owner === player else { return }
    DispatchQueue.main.async {
      MPNowPlayingInfoCenter.default().nowPlayingInfo = info
      MPNowPlayingInfoCenter.default().playbackState = playing ? .playing : .paused
    }
  }

  static func owns(_ player: HybridAudioPlayer) -> Bool { owner === player }

  private static func removeTargets() {
    for (command, target) in targets {
      command.removeTarget(target)
      command.isEnabled = false
    }
    targets = []
  }

  /// Applies a command to the owner on the audio queue. `nil` toggles.
  private static func send(_ command: NativeRemoteCommand?, seconds: Double = 0) -> MPRemoteCommandHandlerStatus {
    AudioSession.sync {
      guard let owner else { return .noActionableNowPlayingItem }
      return owner.remote(command, seconds: seconds) ? .success : .commandFailed
    }
  }
}

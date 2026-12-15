internal import AVFoundation
internal import AVKit
internal import NitroLayout
internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

/// Calls a JavaScript callback from a player event, reporting what it throws.
private func report(_ call: () throws -> Void) {
  do { try call() } catch { UIErrorHandler.report(error) }
}

/// The view the player draws into: an `AVPlayerViewController`'s view when controls are on, an
/// `AVPlayerLayer` when they are off.
final class VideoContainerView: UIView {
  let playerLayer = AVPlayerLayer()
  let controller = AVPlayerViewController()
  var onWindowChange: ((Bool) -> Void)?

  override init(frame: CGRect) {
    super.init(frame: frame)
    backgroundColor = .black
    clipsToBounds = true
    layer.addSublayer(playerLayer)
    controller.allowsPictureInPicturePlayback = false
    controller.entersFullScreenWhenPlaybackBegins = false
    controller.updatesNowPlayingInfoCenter = false
  }

  required init?(coder: NSCoder) {
    fatalError("init(coder:) has not been implemented")
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    playerLayer.frame = bounds
    controller.view.frame = bounds
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    onWindowChange?(window != nil)
  }
}

/// Follows Picture in Picture for both presentations: the layer's own controller and
/// `AVPlayerViewController`'s, whose system button starts it with controls on. The system calls
/// these on the main thread.
final class PictureInPictureObserver: NSObject, AVPictureInPictureControllerDelegate, AVPlayerViewControllerDelegate {
  var onChange: ((Bool) -> Void)?

  func pictureInPictureControllerDidStartPictureInPicture(_ controller: AVPictureInPictureController) {
    onChange?(true)
  }

  func pictureInPictureControllerDidStopPictureInPicture(_ controller: AVPictureInPictureController) {
    onChange?(false)
  }

  func pictureInPictureController(
    _ controller: AVPictureInPictureController, failedToStartPictureInPictureWithError error: Error
  ) {
    onChange?(false)
  }

  /// The player view never went away, so there is nothing to restore.
  func pictureInPictureController(
    _ controller: AVPictureInPictureController,
    restoreUserInterfaceForPictureInPictureStopWithCompletionHandler completion: @escaping (Bool) -> Void
  ) {
    completion(true)
  }

  func playerViewControllerDidStartPictureInPicture(_ controller: AVPlayerViewController) {
    onChange?(true)
  }

  func playerViewControllerDidStopPictureInPicture(_ controller: AVPlayerViewController) {
    onChange?(false)
  }

  func playerViewController(
    _ controller: AVPlayerViewController, failedToStartPictureInPictureWithError error: Error
  ) {
    onChange?(false)
  }

  func playerViewController(
    _ controller: AVPlayerViewController,
    restoreUserInterfaceForPictureInPictureStopWithCompletionHandler completion: @escaping (Bool) -> Void
  ) {
    completion(true)
  }
}

/// A seek waiting for the video to be ready: one from JavaScript, or the position to restore after
/// the view comes back to the window.
private struct PendingSeek {
  let seconds: Double
  let promise: (any Promise<Void>)?
}

/// A video player: `AVPlayer`, with the system controls or none.
final class HybridFlyckVideoView: HybridFlyckVideoViewSpec {
  typealias AllowedChildrenType = Never

  let layoutNode = LayoutNode()
  let view = VideoContainerView()
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  private var player: AVPlayer?
  private var observations: [NSKeyValueObservation] = []
  private var timeObserver: Any?
  private var itemObservers: [NSObjectProtocol] = []
  private var status: VideoStatus = .idle
  private var pendingSeek: PendingSeek?
  /// Plays once the video is ready: after a retry from play(), or to resume after the window.
  private var playWhenReady = false
  private var needsLoad = false

  var source = "" { didSet { if source != oldValue { needsLoad = true } } }
  var headers: [String: String] = [:] { didSet { if headers != oldValue { needsLoad = true } } }
  private var pip: AVPictureInPictureController?
  private let pipObserver = PictureInPictureObserver()
  /// Showing in Picture in Picture: the player then outlives the view leaving the window.
  private var pipActive = false
  var pictureInPicture = false { didSet { configurePictureInPicture() } }
  var pictureInPictureSupported: Bool {
    pictureInPicture && AVPictureInPictureController.isPictureInPictureSupported()
      && (Bundle.main.object(forInfoDictionaryKey: "UIBackgroundModes") as? [String])?.contains("audio") == true
  }
  var pictureInPictureActive: Bool { pipActive }
  var onPictureInPicture: (any Callback<(Bool), Void>)?

  private func configurePictureInPicture() {
    view.controller.allowsPictureInPicturePlayback = controls && pictureInPictureSupported
    if !controls && pictureInPictureSupported && player != nil {
      if pip == nil {
        pip = AVPictureInPictureController(playerLayer: view.playerLayer)
        pip?.delegate = pipObserver
      }
    } else {
      pip?.stopPictureInPicture()
      pip = nil
    }
  }

  func enterPictureInPicture() throws -> Bool {
    // AVPlayerViewController owns the system PiP button when controls are visible.
    guard view.window != nil, let pip, pip.isPictureInPicturePossible else { return false }
    if !pip.isPictureInPictureActive { pip.startPictureInPicture() }
    return true
  }

  var controls = false { didSet { applyPresentation() } }
  var autoplay = false
  var loop = false
  var muted = false { didSet { player?.isMuted = muted } }
  var contentFit: VideoContentFit = .contain { didSet { applyPresentation() } }
  var onStatus: (any Callback<(VideoStatus, Double, String), Void>)?
  var onProgress: (any Callback<(Double, Double), Void>)?
  var onEnd: (any Callback<(), Void>)?

  override init() throws {
    try super.init()
    view.controller.delegate = pipObserver
    pipObserver.onChange = { [weak self] active in self?.pictureInPictureChanged(active) }
    view.onWindowChange = { [weak self] inWindow in
      guard let self else { return }
      if inWindow {
        if self.needsLoad || (self.player == nil && !self.source.isEmpty) { self.load() }
      } else {
        self.leaveWindow()
      }
    }
  }

  deinit {
    pip?.stopPictureInPicture()
    pendingSeek?.promise?.resolve()
    if let timeObserver, let player { player.removeTimeObserver(timeObserver) }
    for observer in itemObservers { NotificationCenter.default.removeObserver(observer) }
    player?.pause()
  }

  func afterUpdate() throws {
    // A video off screen loads when it gets there, so views that never show hold no player.
    guard needsLoad, view.window != nil else { return }
    load()
  }

  var currentTime: Double {
    let seconds = player?.currentTime().seconds ?? 0
    return seconds.isFinite ? seconds : 0
  }

  var duration: Double {
    let seconds = player?.currentItem?.duration.seconds ?? 0
    return seconds.isFinite ? seconds : 0
  }

  func play() throws {
    if status == .error {
      // Try the source again, such as after the network came back.
      playWhenReady = true
      return load()
    }
    guard let player else {
      // Not loaded yet, such as off screen: plays once it is.
      playWhenReady = !source.isEmpty
      return
    }
    if status == .ended { player.seek(to: .zero) }
    prepareAudioSession()
    player.play()
  }

  func pause() throws {
    playWhenReady = false
    player?.pause()
  }

  func seek(seconds: Double) throws -> any Promise<Void> {
    let promise: any Promise<Void> = .pending()
    if source.isEmpty || status == .error {
      promise.reject(error: RuntimeError("There is no video to seek in."))
      return promise
    }
    guard let player, player.currentItem?.status == .readyToPlay else {
      // Applied once the item is ready; a newer seek replaces this one, which settles now.
      pendingSeek?.promise?.resolve()
      pendingSeek = PendingSeek(seconds: seconds, promise: promise)
      return promise
    }
    perform(seek: seconds, on: player, promise: promise)
    return promise
  }

  private func perform(seek seconds: Double, on player: AVPlayer, promise: (any Promise<Void>)?) {
    let clamped = max(0, duration > 0 ? min(seconds, duration) : seconds)
    let time = CMTime(seconds: clamped, preferredTimescale: 600)
    player.seek(to: time, toleranceBefore: .zero, toleranceAfter: .zero) { [weak self] _ in
      DispatchQueue.main.async {
        guard let self else {
          promise?.resolve()
          return
        }
        if self.status == .ended { self.setStatus(player.rate > 0 ? .playing : .paused) }
        self.reportProgress()
        promise?.resolve()
      }
    }
  }

  private func setStatus(_ next: VideoStatus, error: String = "") {
    guard next != status || next == .error else { return }
    status = next
    let duration = self.duration
    report { try onStatus?.callSync((next, duration, error)) }
  }

  private func reportProgress() {
    let current = currentTime
    let total = duration
    report { try onProgress?.callSync((current, total)) }
  }

  /// Unmuted playback needs a playback category to be heard with the ring switch on silent; muted
  /// playback should not stop other apps' audio. A category another part of the app chose, such as
  /// for recording, is left alone.
  private func prepareAudioSession() {
    let session = AVAudioSession.sharedInstance()
    let category = session.category
    guard category == .soloAmbient || category == .ambient || category == .playback else { return }
    if muted {
      if category == .soloAmbient { try? session.setCategory(.ambient) }
    } else if category != .playback {
      try? session.setCategory(.playback, mode: .moviePlayback)
    }
  }

  private func applyPresentation() {
    let gravity: AVLayerVideoGravity =
      switch contentFit {
      case .contain: .resizeAspect
      case .cover: .resizeAspectFill
      case .fill: .resize
      }
    view.playerLayer.videoGravity = gravity
    view.controller.videoGravity = gravity
    if controls {
      view.playerLayer.player = nil
      view.controller.player = player
      if view.controller.view.superview !== view {
        view.addSubview(view.controller.view)
        view.controller.view.frame = view.bounds
      }
    } else {
      view.controller.player = nil
      view.controller.view.removeFromSuperview()
      view.playerLayer.player = player
    }
    configurePictureInPicture()
  }

  private func pictureInPictureChanged(_ active: Bool) {
    guard active != pipActive else { return }
    pipActive = active
    report { try onPictureInPicture?.callSync(active) }
    // Closed while the view was off screen: release the player now, as leaving the window would have.
    if !active && view.window == nil { leaveWindow() }
  }

  /// Off screen: the player and its buffers go, keeping where it was to pick up from on return.
  /// Not while in Picture in Picture, which plays on from this player.
  private func leaveWindow() {
    guard !pipActive, let player else { return }
    let position = currentTime
    let wasPlaying = player.rate > 0 || playWhenReady
    let waiting = pendingSeek
    unload()
    if let waiting {
      pendingSeek = waiting
    } else if position > 0 {
      pendingSeek = PendingSeek(seconds: position, promise: nil)
    }
    playWhenReady = wasPlaying
    needsLoad = true
  }

  private func unload() {
    pip?.stopPictureInPicture()
    pip = nil
    if let timeObserver, let player { player.removeTimeObserver(timeObserver) }
    timeObserver = nil
    observations = []
    for observer in itemObservers { NotificationCenter.default.removeObserver(observer) }
    itemObservers = []
    player?.pause()
    player = nil
    view.playerLayer.player = nil
    view.controller.player = nil
  }

  private func load() {
    needsLoad = false
    unload()
    guard !source.isEmpty, let url = URL(string: source) else {
      pendingSeek?.promise?.reject(error: RuntimeError("The video was unloaded."))
      pendingSeek = nil
      playWhenReady = false
      setStatus(.idle)
      return
    }
    let asset = AVURLAsset(url: url, options: headers.isEmpty ? nil : ["AVURLAssetHTTPHeaderFieldsKey": headers])
    let item = AVPlayerItem(asset: asset)
    let player = AVPlayer(playerItem: item)
    player.isMuted = muted
    self.player = player
    applyPresentation()
    status = .idle
    setStatus(.loading)

    observations = [
      item.observe(\.status, options: [.new]) { [weak self] item, _ in
        DispatchQueue.main.async { self?.itemStatusChanged(item) }
      },
      player.observe(\.timeControlStatus, options: [.new]) { [weak self] player, _ in
        DispatchQueue.main.async { self?.timeControlChanged(player) }
      },
    ]
    timeObserver = player.addPeriodicTimeObserver(forInterval: CMTime(value: 1, timescale: 4), queue: .main) {
      [weak self] _ in
      guard let self, self.player?.rate ?? 0 > 0 else { return }
      self.reportProgress()
    }
    let center = NotificationCenter.default
    itemObservers = [
      center.addObserver(forName: .AVPlayerItemDidPlayToEndTime, object: item, queue: .main) { [weak self] _ in
        self?.reachedEnd()
      },
      // A stream that stops partway, such as when the network drops, fails without changing the
      // item's status.
      center.addObserver(forName: .AVPlayerItemFailedToPlayToEndTime, object: item, queue: .main) {
        [weak self] notification in
        let error = notification.userInfo?[AVPlayerItemFailedToPlayToEndTimeErrorKey] as? Error
        self?.failed(error?.localizedDescription ?? "The video stopped before its end.")
      },
    ]
  }

  private func reachedEnd() {
    reportProgress()
    report { try onEnd?.callSync(()) }
    if loop {
      // Looping goes on playing, as on Android: no `ended` in between.
      player?.seek(to: .zero)
      player?.play()
    } else {
      setStatus(.ended)
    }
  }

  private func failed(_ message: String) {
    playWhenReady = false
    setStatus(.error, error: message)
    if let waiting = pendingSeek {
      pendingSeek = nil
      waiting.promise?.reject(error: RuntimeError("The video could not be played."))
    }
  }

  private func itemStatusChanged(_ item: AVPlayerItem) {
    guard item === player?.currentItem else { return }
    switch item.status {
    case .readyToPlay:
      if status == .loading || status == .idle {
        setStatus(.ready)
        if let waiting = pendingSeek, let player {
          pendingSeek = nil
          perform(seek: waiting.seconds, on: player, promise: waiting.promise)
        }
        if autoplay || playWhenReady {
          playWhenReady = false
          prepareAudioSession()
          player?.play()
        }
      }
    case .failed:
      failed(item.error?.localizedDescription ?? "The video could not be played.")
    default:
      break
    }
  }

  private func timeControlChanged(_ player: AVPlayer) {
    guard player === self.player, status != .loading, status != .idle, status != .error else { return }
    switch player.timeControlStatus {
    case .playing: setStatus(.playing)
    case .waitingToPlayAtSpecifiedRate: setStatus(.buffering)
    case .paused: if status != .ended { setStatus(.paused) }
    @unknown default: break
    }
  }
}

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
  private var endObserver: NSObjectProtocol?
  private var status: VideoStatus = .idle
  private var pendingSeek: (Double, any Promise<Void>)?
  private var needsLoad = false

  var source = "" { didSet { if source != oldValue { needsLoad = true } } }
  var headers: [String: String] = [:] { didSet { if headers != oldValue { needsLoad = true } } }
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
    view.onWindowChange = { [weak self] inWindow in
      guard let self else { return }
      if inWindow {
        if self.player == nil, !self.source.isEmpty { self.load() }
      } else {
        // Off screen for good, or moving: stop decoding until it is back.
        self.player?.pause()
      }
    }
  }

  deinit {
    unload()
  }

  func afterUpdate() throws {
    guard needsLoad else { return }
    needsLoad = false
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
    if status == .ended { player?.seek(to: .zero) }
    player?.play()
  }

  func pause() throws {
    player?.pause()
  }

  func seek(seconds: Double) throws -> any Promise<Void> {
    let promise: any Promise<Void> = .pending()
    guard let player, player.currentItem?.status == .readyToPlay else {
      // Applied once the item is ready.
      pendingSeek = (seconds, promise)
      return promise
    }
    perform(seek: seconds, on: player, promise: promise)
    return promise
  }

  private func perform(seek seconds: Double, on player: AVPlayer, promise: any Promise<Void>) {
    let clamped = max(0, duration > 0 ? min(seconds, duration) : seconds)
    let time = CMTime(seconds: clamped, preferredTimescale: 600)
    player.seek(to: time, toleranceBefore: .zero, toleranceAfter: .zero) { [weak self] _ in
      DispatchQueue.main.async {
        guard let self else { return promise.resolve() }
        if self.status == .ended { self.setStatus(player.rate > 0 ? .playing : .paused) }
        self.reportProgress()
        promise.resolve()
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
  }

  private func unload() {
    if let timeObserver, let player { player.removeTimeObserver(timeObserver) }
    timeObserver = nil
    observations = []
    if let endObserver { NotificationCenter.default.removeObserver(endObserver) }
    endObserver = nil
    player?.pause()
    player = nil
    view.playerLayer.player = nil
    view.controller.player = nil
  }

  private func load() {
    unload()
    status = .idle
    guard !source.isEmpty, let url = URL(string: source) else {
      setStatus(.idle)
      return
    }
    let asset = AVURLAsset(url: url, options: headers.isEmpty ? nil : ["AVURLAssetHTTPHeaderFieldsKey": headers])
    let item = AVPlayerItem(asset: asset)
    let player = AVPlayer(playerItem: item)
    player.isMuted = muted
    self.player = player
    applyPresentation()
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
    endObserver = NotificationCenter.default.addObserver(
      forName: .AVPlayerItemDidPlayToEndTime, object: item, queue: .main
    ) { [weak self] _ in
      guard let self else { return }
      self.reportProgress()
      self.setStatus(.ended)
      report { try self.onEnd?.callSync(()) }
      if self.loop {
        self.player?.seek(to: .zero)
        self.player?.play()
      }
    }
  }

  private func itemStatusChanged(_ item: AVPlayerItem) {
    guard item === player?.currentItem else { return }
    switch item.status {
    case .readyToPlay:
      if status == .loading || status == .idle {
        setStatus(.ready)
        if let (seconds, promise) = pendingSeek, let player {
          pendingSeek = nil
          perform(seek: seconds, on: player, promise: promise)
        }
        if autoplay { player?.play() }
      }
    case .failed:
      setStatus(.error, error: item.error?.localizedDescription ?? "The video could not be played.")
      if let (_, promise) = pendingSeek {
        pendingSeek = nil
        promise.reject(error: RuntimeError("The video could not be played."))
      }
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

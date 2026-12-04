internal import AVFoundation
internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

/// A view backed by an `AVPlayerLayer`.
final class SplashVideoView: UIView {
  override class var layerClass: AnyClass { AVPlayerLayer.self }
  var playerLayer: AVPlayerLayer { layer as! AVPlayerLayer }
}

/// Plays a bundled video once, muted and without controls, and reports its end, or a failure to play as its end.
final class HybridSplashVideo: HybridSplashVideoSpec {
  typealias AllowedChildrenType = Never

  let view = SplashVideoView()
  let layoutNode = LayoutNode()
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []
  private var endObserver: NSObjectProtocol?
  private var failObserver: NSObjectProtocol?
  private var statusObservation: NSKeyValueObservation?
  private var ended = false

  var onEnd: (any Callback<(), Void>)?

  var resizeMode: SplashVideoResizeMode = .cover {
    didSet { view.playerLayer.videoGravity = resizeMode == .contain ? .resizeAspect : .resizeAspectFill }
  }

  var source: String = "" {
    didSet {
      guard source != oldValue else { return }
      play()
    }
  }

  override init() throws {
    try super.init()
    view.backgroundColor = .clear
    view.playerLayer.videoGravity = .resizeAspectFill
  }

  private func play() {
    let name = (source as NSString).deletingPathExtension
    let ext = (source as NSString).pathExtension
    guard let url = Bundle.main.url(forResource: name, withExtension: ext.isEmpty ? "mp4" : ext) else {
      finish()
      return
    }
    let item = AVPlayerItem(url: url)
    let player = AVPlayer(playerItem: item)
    player.isMuted = true
    stopObserving()
    endObserver = NotificationCenter.default.addObserver(
      forName: .AVPlayerItemDidPlayToEndTime, object: item, queue: .main
    ) { [weak self] _ in self?.finish() }
    // A file that cannot be decoded, or playback that stops early, ends the intro too.
    failObserver = NotificationCenter.default.addObserver(
      forName: .AVPlayerItemFailedToPlayToEndTime, object: item, queue: .main
    ) { [weak self] _ in self?.finish() }
    statusObservation = item.observe(\.status, options: [.initial, .new]) { [weak self] item, _ in
      guard item.status == .failed else { return }
      DispatchQueue.main.async { self?.finish() }
    }
    view.playerLayer.player = player
    player.play()
  }

  private func finish() {
    if ended { return }
    ended = true
    do {
      try onEnd?.callSync(())
    } catch {
      UIErrorHandler.report(error)
    }
  }

  private func stopObserving() {
    if let endObserver { NotificationCenter.default.removeObserver(endObserver) }
    if let failObserver { NotificationCenter.default.removeObserver(failObserver) }
    statusObservation?.invalidate()
    endObserver = nil
    failObserver = nil
    statusObservation = nil
  }

  deinit {
    stopObserving()
  }
}

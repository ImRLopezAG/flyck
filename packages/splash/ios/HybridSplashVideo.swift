internal import AVFoundation
internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

/// A view backed by an `AVPlayerLayer`.
final class SplashVideoView: UIView {
  override class var layerClass: AnyClass { AVPlayerLayer.self }
  var playerLayer: AVPlayerLayer { layer as! AVPlayerLayer }
}

/// Plays a bundled video once, muted and without controls, and reports its end.
final class HybridSplashVideo: HybridSplashVideoSpec {
  typealias AllowedChildrenType = Never

  let view = SplashVideoView()
  let layoutNode = LayoutNode()
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []
  private var endObserver: NSObjectProtocol?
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
    if let endObserver { NotificationCenter.default.removeObserver(endObserver) }
    endObserver = NotificationCenter.default.addObserver(
      forName: .AVPlayerItemDidPlayToEndTime, object: item, queue: .main
    ) { [weak self] _ in self?.finish() }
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

  deinit {
    if let endObserver { NotificationCenter.default.removeObserver(endObserver) }
  }
}

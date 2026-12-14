internal import Lottie
internal import NitroLayout
internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

// Keep the player in a superview so Lottie receives window moves when Nitro detaches the host.
final class FlyckLottieContainer: UIView {
  let player = LottieAnimationView(frame: .zero)
  var onAttach: (() -> Void)?

  override func layoutSubviews() {
    super.layoutSubviews()
    player.frame = bounds
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    if window != nil { onAttach?() }
  }
}

final class HybridFlyckLottieView: HybridFlyckLottieViewSpec {
  typealias AllowedChildrenType = Never

  let view = FlyckLottieContainer(frame: .zero)
  private var player: LottieAnimationView { view.player }
  let layoutNode = LayoutNode()
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  var source = ""
  var loop = false {
    didSet { if loop != oldValue { player.loopMode = loop ? .loop : .playOnce } }
  }
  var speed = 1.0 {
    didSet { if speed != oldValue { player.animationSpeed = CGFloat(speed) } }
  }
  var onReady: (any Callback<(), Void>)?
  var onFailure: (any Callback<String, Void>)?
  var onFinish: (any Callback<Double, Void>)?
  var progress: Double { Double(player.realtimeAnimationProgress) }

  private var startedLoad = false
  private var disposed = false
  private var run: Double?
  private var pending: Double?

  override init() throws {
    try super.init()
    view.addSubview(player)
    view.onAttach = { [weak self] in
      guard let self, let pending = self.pending else { return }
      self.play(run: pending)
    }
    player.contentMode = .scaleAspectFit
    player.backgroundBehavior = .pauseAndRestore
  }

  // The React host is keyed by serialized source. Decode once, after refs have mounted.
  func afterUpdate() throws {
    guard !startedLoad else { return }
    startedLoad = true
    let data = Data(source.utf8)
    DispatchQueue.global(qos: .userInitiated).async { [weak self] in
      let result = Result { try LottieAnimation.from(data: data) }
      DispatchQueue.main.async { [weak self] in
        guard let self, !self.disposed else { return }
        switch result {
        case .success(let animation):
          guard !animation.bounds.isEmpty, animation.framerate.isFinite, animation.framerate > 0,
                animation.endFrame > animation.startFrame else {
            self.emit(self.onFailure, "Invalid Lottie dimensions or timing")
            return
          }
          self.player.animation = animation
          self.emit(self.onReady, ())
        case .failure(let error):
          self.emit(self.onFailure, error.localizedDescription)
        }
      }
    }
  }

  func play(run: Double) {
    guard view.window != nil else {
      pending = run
      return
    }
    pending = nil
    self.run = run
    if player.currentProgress >= 1 { player.currentProgress = 0 }
    // A loop always returns to the first frame. A single pass resumes at the exact seek position.
    player.play(fromProgress: loop ? 0 : player.currentProgress, toProgress: 1) { [weak self] finished in
      guard let self, finished, self.run == run else { return }
      self.run = nil
      self.emit(self.onFinish, run)
    }
  }

  func pause() {
    pending = nil
    run = nil
    player.pause()
  }

  func seek(progress: Double) {
    pause()
    player.currentProgress = CGFloat(progress)
  }

  func dispose() {
    disposed = true
    pause()
    player.animation = nil
    onReady = nil
    onFailure = nil
    onFinish = nil
  }

  private func emit<T>(_ callback: (any Callback<T, Void>)?, _ value: T) {
    do { try callback?.callSync(value) } catch { UIErrorHandler.report(error) }
  }
}

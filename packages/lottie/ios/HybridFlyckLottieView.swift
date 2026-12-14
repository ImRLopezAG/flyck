internal import Lottie
internal import NitroLayout
internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

final class HybridFlyckLottieView: HybridFlyckLottieViewSpec {
  typealias AllowedChildrenType = Never

  let view = LottieAnimationView()
  let layoutNode = LayoutNode()
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  var source = ""
  var loop = false {
    didSet { if loop != oldValue { view.loopMode = loop ? .loop : .playOnce } }
  }
  var speed = 1.0 {
    didSet { if speed != oldValue { view.animationSpeed = CGFloat(speed) } }
  }
  var onReady: (any Callback<(), Void>)?
  var onFailure: (any Callback<String, Void>)?
  var onFinish: (any Callback<Double, Void>)?
  var progress: Double { Double(view.realtimeAnimationProgress) }

  private var startedLoad = false
  private var disposed = false
  private var run: Double?

  override init() throws {
    try super.init()
    view.contentMode = .scaleAspectFit
    view.backgroundBehavior = .pauseAndRestore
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
          self.view.animation = animation
          self.emit(self.onReady, ())
        case .failure(let error):
          self.emit(self.onFailure, error.localizedDescription)
        }
      }
    }
  }

  func play(run: Double) {
    self.run = run
    if view.currentProgress >= 1 { view.currentProgress = 0 }
    view.play { [weak self] finished in
      guard let self, finished, self.run == run else { return }
      self.run = nil
      self.emit(self.onFinish, run)
    }
  }

  func pause() {
    run = nil
    view.pause()
  }

  func seek(progress: Double) {
    pause()
    view.currentProgress = CGFloat(progress)
  }

  func dispose() {
    disposed = true
    pause()
    view.animation = nil
    onReady = nil
    onFailure = nil
    onFinish = nil
  }

  private func emit<T>(_ callback: (any Callback<T, Void>)?, _ value: T) {
    do { try callback?.callSync(value) } catch { UIErrorHandler.report(error) }
  }
}

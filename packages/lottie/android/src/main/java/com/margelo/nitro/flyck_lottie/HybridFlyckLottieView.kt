package com.margelo.nitro.flyck_lottie

import android.animation.Animator
import android.animation.AnimatorListenerAdapter
import android.animation.ValueAnimator
import android.view.View
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import com.airbnb.lottie.LottieAnimationView
import com.airbnb.lottie.LottieComposition
import com.airbnb.lottie.LottieCompositionFactory
import com.airbnb.lottie.LottieDrawable
import com.airbnb.lottie.LottieListener
import com.airbnb.lottie.LottieTask
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callOnUI
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState

class HybridFlyckLottieView private constructor(
  private val player: LottieAnimationView,
  override val nativeState: ViewState,
) : HybridFlyckLottieViewSpec(), NativeView, ViewOperations by nativeState {
  override var source = ""
  override var loop = false
    set(value) {
      field = value
      player.repeatCount = if (value) ValueAnimator.INFINITE else 0
    }
  override var speed = 1.0
    set(value) {
      field = value
      player.speed = value.toFloat()
    }
  override var onReady: Callback<() -> Unit>? = null
  override var onFailure: Callback<(String) -> Unit>? = null
  override var onFinish: Callback<(Double) -> Unit>? = null
  override val progress: Double get() = player.progress.toDouble()

  private var run: Double? = null
  private var startedLoad = false
  private var disposed = false
  private var task: LottieTask<LottieComposition>? = null
  private val loaded = LottieListener<LottieComposition> { composition ->
    // A completed task can notify both inline during registration and on the main queue.
    if (!disposed && task != null) {
      task = null
      if (composition.bounds.isEmpty || !composition.frameRate.isFinite() || composition.frameRate <= 0f ||
        !composition.durationFrames.isFinite() || composition.durationFrames <= 0f) {
        onFailure?.callOnUI("Invalid Lottie dimensions or timing")
      } else {
        player.setComposition(composition)
        onReady?.callOnUI()
      }
    }
  }
  private val failed = LottieListener<Throwable> { error ->
    if (!disposed && task != null) {
      task = null
      onFailure?.callOnUI(error.message ?: "Invalid Lottie JSON")
    }
  }

  // Observe only while mounted. Stop the animator without losing playback intent.
  private var owner: LifecycleOwner? = null
  private var foreground = false
  private val lifecycle = object : DefaultLifecycleObserver {
    override fun onStart(owner: LifecycleOwner) {
      foreground = true
      if (run != null) player.resumeAnimation()
    }
    override fun onStop(owner: LifecycleOwner) = suspendPlayback()
  }
  private fun suspendPlayback() {
    foreground = false
    player.pauseAnimation()
  }
  private fun detach() {
    suspendPlayback()
    owner?.lifecycle?.removeObserver(lifecycle)
    owner = null
  }
  private val attachment = object : View.OnAttachStateChangeListener {
    override fun onViewAttachedToWindow(view: View) {
      owner = AndroidHost.activity
      owner?.lifecycle?.addObserver(lifecycle)
    }
    override fun onViewDetachedFromWindow(view: View) = detach()
  }

  init {
    nativeState.bind(this)
    player.addOnAttachStateChangeListener(attachment)
    player.addAnimatorListener(object : AnimatorListenerAdapter() {
      override fun onAnimationEnd(animation: Animator) {
        val id = run ?: return
        run = null
        onFinish?.callOnUI(id)
      }
    })
  }

  override fun afterUpdate() {
    nativeState.afterUpdate()
    if (startedLoad || disposed) return
    startedLoad = true
    // A task may deliver a cached result immediately. Start after React installs the ref.
    player.post {
      if (!disposed) {
        val load = LottieCompositionFactory.fromJsonString(source, null)
        task = load
        load.addListener(loaded).addFailureListener(failed)
      }
    }
  }

  override fun play(run: Double) {
    this.run = run
    if (foreground) player.resumeAnimation()
  }

  override fun pause() {
    run = null
    player.pauseAnimation()
  }

  override fun seek(progress: Double) {
    pause()
    player.progress = progress.toFloat()
  }

  override fun dispose() {
    disposed = true
    run = null
    task?.removeListener(loaded)?.removeFailureListener(failed)
    task = null
    player.removeOnAttachStateChangeListener(attachment)
    detach()
    player.removeAllAnimatorListeners()
    player.cancelAnimation()
    (player.drawable as? LottieDrawable)?.clearComposition()
    onReady = null
    onFailure = null
    onFinish = null
    super.dispose()
  }

  companion object : HybridFlyckLottieViewSpec.Companion {
    override fun constructor(): HybridFlyckLottieView {
      val player = LottieAnimationView(AndroidHost.context)
      return HybridFlyckLottieView(player, ViewState(player))
    }
  }
}

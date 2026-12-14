package com.margelo.nitro.flyck

import android.animation.Animator
import android.animation.AnimatorListenerAdapter
import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.os.Build
import android.view.SurfaceView
import android.view.TextureView
import android.view.View
import android.view.ViewGroup
import android.view.ViewTreeObserver
import android.view.WindowManager
import android.view.accessibility.AccessibilityManager
import android.view.animation.DecelerateInterpolator
import android.widget.EditText
import android.widget.ImageView
import android.text.method.PasswordTransformationMethod
import android.widget.TextView
import com.margelo.nitro.renderer.HybridViewSpec
import com.margelo.nitro.renderer.NativeView
import java.util.WeakHashMap

class HybridSharedSnapshot : HybridSharedSnapshotSpec(), View.OnAttachStateChangeListener,
  ViewTreeObserver.OnPreDrawListener, ViewTreeObserver.OnWindowFocusChangeListener {
  private var root: ViewGroup? = null
  private var target: View? = null
  private var image: ImageView? = null
  private var animator: ValueAnimator? = null
  private var alpha: Float? = null
  private var appliedAlpha = 0f
  private val origin = IntArray(2)
  private val end = IntArray(2)
  private val offset = IntArray(2)
  private val timeout = Runnable { cancel() }
  private var millis = 0L

  private fun HybridViewSpec.element() = (this as? NativeView)?.nativeState?.view

  override fun setSensitive(view: HybridViewSpec, sensitive: Boolean) {
    val element = view.element() ?: return
    if (!sensitive) {
      protectedViews.remove(element)
      return
    }
    protectedViews[element] = true
    for (handoff in live.keys.toList()) {
      val destination = handoff.target ?: continue
      if (handoff.protectedAncestor(destination) || handoff.excluded(destination)) handoff.cancel()
    }
  }

  private fun protectedAncestor(view: View): Boolean {
    var parent = view.parent
    while (parent is View) {
      if (protectedViews.containsKey(parent) || parent.alpha == 0f) return true
      parent = parent.parent
    }
    return false
  }

  private fun excluded(view: View): Boolean {
    if (protectedViews.containsKey(view) || view is EditText || view is SurfaceView ||
      view is TextureView || (view is TextView && view.transformationMethod is PasswordTransformationMethod)
    ) return true
    if (view is ViewGroup) {
      for (i in 0 until view.childCount) if (excluded(view.getChildAt(i))) return true
    }
    return false
  }

  private fun allowed(host: ViewGroup): Boolean {
    val params = host.layoutParams as? WindowManager.LayoutParams ?: return false
    if (params.flags and WindowManager.LayoutParams.FLAG_SECURE != 0 || !host.hasWindowFocus()) return false
    val manager = host.context.getSystemService(Context.ACCESSIBILITY_SERVICE) as AccessibilityManager
    return !manager.isTouchExplorationEnabled &&
      (Build.VERSION.SDK_INT < 26 || ValueAnimator.areAnimatorsEnabled())
  }

  override fun capture(source: HybridViewSpec): Boolean {
    val view = source.element() ?: return false
    val host = view.rootView as? ViewGroup ?: return false
    if (live.size >= 4 || !view.isShown || view.alpha <= 0f || !allowed(host) ||
      view.width !in 1..4096 || view.height !in 1..4096 ||
      view.width * view.height > 2_000_000 || protectedAncestor(view) || excluded(view)
    ) return false
    val bitmap = try {
      Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888).also {
        view.draw(Canvas(it))
      }
    } catch (_: RuntimeException) {
      // Hardware-only content cannot always be drawn into a software canvas.
      return false
    } catch (_: OutOfMemoryError) {
      return false
    }
    root = host
    live[this] = true
    view.getLocationInWindow(origin)
    host.getLocationInWindow(offset)
    origin[0] -= offset[0]
    origin[1] -= offset[1]
    image = ImageView(view.context).apply {
      importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
      scaleType = ImageView.ScaleType.FIT_XY
      setImageBitmap(bitmap)
      layout(origin[0], origin[1], origin[0] + view.width, origin[1] + view.height)
      pivotX = 0f
      pivotY = 0f
    }
    host.postDelayed(timeout, 250)
    return true
  }

  override fun play(destination: HybridViewSpec, duration: Double) {
    val host = root ?: return
    val view = destination.element() ?: return cancel()
    if (!allowed(host) || duration <= 0 || (view.isAttachedToWindow && view.rootView !== host)) return cancel()
    target = view
    millis = (duration * 1000).toLong()
    view.addOnAttachStateChangeListener(this)
    host.viewTreeObserver.addOnWindowFocusChangeListener(this)
    host.viewTreeObserver.addOnPreDrawListener(this)
    host.invalidate()
  }

  override fun onPreDraw(): Boolean {
    val host = root ?: return true
    val view = target ?: return true
    if (!allowed(host) || (view.isAttachedToWindow && view.rootView !== host)) {
      cancel()
      return true
    }
    if (view.rootView !== host || !view.isShown || view.width == 0 || view.height == 0) return true
    val overlay = image
    if (overlay == null || protectedAncestor(view) || excluded(view)) {
      cancel()
      return true
    }
    host.overlay.add(overlay)
    host.viewTreeObserver.removeOnPreDrawListener(this)
    host.removeCallbacks(timeout)
    alpha = view.alpha
    view.alpha = 0f
    val animation = ValueAnimator.ofFloat(0f, 1f)
    animator = animation
    animation.duration = millis
    animation.interpolator = DecelerateInterpolator()
    animation.addUpdateListener { update(it.animatedFraction) }
    animation.addListener(object : AnimatorListenerAdapter() {
      override fun onAnimationEnd(animation: Animator) = this@HybridSharedSnapshot.cancel()
    })
    animation.start()
    return true
  }

  private fun update(progress: Float) {
    val view = target ?: return
    val overlay = image ?: return
    val host = root ?: return
    if (!view.isShown || !allowed(host) || view.alpha != appliedAlpha) return cancel()
    view.getLocationInWindow(end)
    host.getLocationInWindow(offset)
    overlay.translationX = (end[0] - offset[0] - origin[0]) * progress
    overlay.translationY = (end[1] - offset[1] - origin[1]) * progress
    overlay.scaleX = 1 + (view.width.toFloat() / overlay.width - 1) * progress
    overlay.scaleY = 1 + (view.height.toFloat() / overlay.height - 1) * progress
    val fade = (4 * progress - 3).coerceAtLeast(0f)
    overlay.alpha = 1 - fade
    view.alpha = (alpha ?: 1f) * fade
    appliedAlpha = view.alpha
  }

  override fun onViewAttachedToWindow(view: View) {}
  override fun onViewDetachedFromWindow(view: View) = cancel()
  override fun onWindowFocusChanged(hasFocus: Boolean) {
    if (!hasFocus) cancel()
  }

  override fun cancel() {
    animator?.removeAllListeners()
    animator?.removeAllUpdateListeners()
    animator?.cancel()
    animator = null
    target?.removeOnAttachStateChangeListener(this)
    if (target?.alpha == appliedAlpha) alpha?.let { target?.alpha = it }
    target = null
    root?.let { host ->
      host.removeCallbacks(timeout)
      if (host.viewTreeObserver.isAlive) {
        host.viewTreeObserver.removeOnPreDrawListener(this)
        host.viewTreeObserver.removeOnWindowFocusChangeListener(this)
      }
      image?.let { host.overlay.remove(it) }
    }
    image = null
    root = null
    live.remove(this)
  }

  companion object : HybridSharedSnapshotSpec.Companion {
    private val protectedViews = WeakHashMap<View, Boolean>()
    private val live = WeakHashMap<HybridSharedSnapshot, Boolean>()
    override fun constructor() = HybridSharedSnapshot()
  }
}

package com.margelo.nitro.audio

import android.os.Handler
import android.os.Looper
import android.view.MotionEvent
import android.view.View
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callSync
import com.margelo.nitro.renderer.GestureHost
import com.margelo.nitro.renderer.HybridViewSpec
import com.margelo.nitro.renderer.NativeView

/**
 * Press-and-hold that never fails on movement and reports the finger's travel, so one gesture
 * covers hold-to-record, slide-to-cancel and slide-to-lock. It owns the view's touches.
 */
class HybridHoldGesture : HybridHoldGestureSpec() {
  override var minimumPressDuration: Double = 0.2
  override var onHold: Callback<(phase: HoldPhase, dx: Double, dy: Double, x: Double) -> Unit>? = null

  private var attached: View? = null
  private val handler = Handler(Looper.getMainLooper())
  private var startX = 0f
  private var startY = 0f
  private var held = false
  /** Where the finger is across the view, in points. */
  private var x = 0.0
  private var down = false

  private val begin = Runnable {
    if (!down) return@Runnable
    held = true
    attached?.parent?.requestDisallowInterceptTouchEvent(true)
    emit(HoldPhase.BEGAN, 0.0, 0.0)
  }

  private fun emit(phase: HoldPhase, dx: Double, dy: Double) {
    onHold?.callSync(phase, dx, dy, x)
  }

  private fun onTouch(view: View, event: MotionEvent) {
    val density = view.resources.displayMetrics.density
    val dx = ((event.rawX - startX) / density).toDouble()
    val dy = ((event.rawY - startY) / density).toDouble()
    x = (event.x / density).toDouble()
    when (event.actionMasked) {
      MotionEvent.ACTION_DOWN -> {
        startX = event.rawX
        startY = event.rawY
        down = true
        held = false
        if (minimumPressDuration <= 0.0) begin.run()
        else handler.postDelayed(begin, (minimumPressDuration * 1000).toLong())
      }
      MotionEvent.ACTION_MOVE -> if (held) emit(HoldPhase.MOVED, dx, dy)
      MotionEvent.ACTION_UP -> finish(if (held) HoldPhase.ENDED else null, dx, dy)
      MotionEvent.ACTION_CANCEL -> finish(if (held) HoldPhase.CANCELLED else null, dx, dy)
    }
  }

  private fun finish(phase: HoldPhase?, dx: Double, dy: Double) {
    handler.removeCallbacks(begin)
    down = false
    held = false
    if (phase != null) emit(phase, dx, dy)
  }

  override fun attach(view: HybridViewSpec) {
    val host = (view as? NativeView)?.nativeState?.view ?: throw IllegalArgumentException("HoldGesture.attach needs a renderer view.")
    handler.post {
      detachNow()
      if (host is GestureHost) {
        host.observeTouch = { event -> onTouch(host, event) }
      } else {
        host.setOnTouchListener { touched, event ->
          onTouch(touched, event)
          true
        }
      }
      attached = host
    }
  }

  override fun detach() {
    handler.post { detachNow() }
  }

  private fun detachNow() {
    val host = attached ?: return
    // A hold under way ends as cancelled, as iOS reports when its recognizer is removed mid-hold.
    if (held) host.parent?.requestDisallowInterceptTouchEvent(false)
    finish(if (held) HoldPhase.CANCELLED else null, 0.0, 0.0)
    if (host is GestureHost) host.observeTouch = null else host.setOnTouchListener(null)
    attached = null
  }

  companion object : HybridHoldGestureSpec.Companion {
    override fun constructor() = HybridHoldGesture()
  }
}

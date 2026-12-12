package com.margelo.nitro.flyck_ui

import com.margelo.nitro.flyck.*

import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.LayoutNode
import com.margelo.nitro.renderer.ViewState
import kotlin.math.ceil

/**
 * The shared base of flyck's native UI components: it owns the Nitro view's Android view
 * and gives the view's Yoga node the size of the hosted control, so the control sits in the same
 * layout tree as the rest of the app without a wrapper of its own.
 */
class HostedContent {
  val container = FrameLayout(AndroidHost.context)
  private var content: View? = null
  /** Called with the milliseconds each Yoga measurement of the content took. */
  var onMeasure: ((Double) -> Unit)? = null

  val state = ViewState(container, LayoutNode.Measure { width, widthMode, height, heightMode ->
    measure(width, widthMode, height, heightMode)
  })

  /**
   * Shows `view` in place of the current content and asks Yoga to measure it.
   *
   * With `remeasureAfterLayout`, the content is measured again after each layout and grows if it
   * needs more height. A view whose measure itself requests a layout, as a Material button group's
   * does (it resets its buttons' margins and shapes each time), must turn it off: measured inside
   * every layout pass, it requests another and the window lays out on every frame (Android 13 logs
   * "requestLayout() improperly called … during second layout pass").
   */
  fun host(view: View, remeasureAfterLayout: Boolean = true) {
    content?.let(container::removeView)
    content = view
    val fill = FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
    container.addView(view, fill)
    state.layoutNode.markDirty()
    if (!remeasureAfterLayout) return
    // A control that grows after Yoga sized it, as an outlined field does at a large font scale once
    // its label and text are laid out, is measured again instead of being clipped.
    view.addOnLayoutChangeListener { laid, _, _, _, _, _, _, _, _ ->
      val width = laid.width
      if (width <= 0) return@addOnLayoutChangeListener
      laid.measure(
        View.MeasureSpec.makeMeasureSpec(width, View.MeasureSpec.EXACTLY),
        View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED),
      )
      if (laid.measuredHeight > laid.height + 1) laid.post { invalidate() }
    }
  }

  /** Asks Yoga to measure the content again, after a change to what it shows. */
  fun invalidate() {
    state.layoutNode.markDirty()
    // A change made outside a render, such as a field's lines after its text is set, still needs
    // a layout pass to apply the new size.
    container.requestLayout()
  }

  private fun measure(width: Float, widthMode: Int, height: Float, heightMode: Int): Long {
    val view = content ?: return 0L
    val start = System.nanoTime()
    val density = container.resources.displayMetrics.density
    view.measure(spec(width, widthMode, density), spec(height, heightMode, density))
    onMeasure?.invoke((System.nanoTime() - start) / 1_000_000.0)
    val measuredWidth = (view.measuredWidth / density).toRawBits().toLong()
    val measuredHeight = (view.measuredHeight / density).toRawBits().toLong() and 0xffffffffL
    return (measuredWidth shl 32) or measuredHeight
  }

  // Yoga's undefined, exactly and at-most modes are 0, 1 and 2.
  private fun spec(value: Float, mode: Int, density: Float): Int {
    if (mode == 0) return View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED)
    val pixels = ceil(value * density).toInt().coerceAtLeast(0)
    val androidMode = if (mode == 1) View.MeasureSpec.EXACTLY else View.MeasureSpec.AT_MOST
    return View.MeasureSpec.makeMeasureSpec(pixels, androidMode)
  }
}

package com.margelo.nitro.flyck_ui

import com.margelo.nitro.flyck.*

import android.content.Context
import android.content.res.ColorStateList
import android.graphics.Canvas
import android.view.MotionEvent
import android.view.VelocityTracker
import android.view.ViewConfiguration
import android.view.View
import android.widget.ImageView
import android.widget.OverScroller
import com.google.android.material.color.MaterialColors
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callSync
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.NitroViewGroup
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState
import kotlin.math.abs
import kotlin.math.roundToInt

/** A drawable, such as a Material Symbol vector, in an ImageView tinted with the theme. */
class HybridControlIcon
private constructor(private val hosted: HostedContent, private val image: ImageView) :
  HybridControlIconSpec(), NativeView, ViewOperations by hosted.state {
  override val nativeState: ViewState = hosted.state

  init {
    nativeState.bind(this)
    image.scaleType = ImageView.ScaleType.FIT_CENTER
    hosted.host(image)
  }

  private var needsUpdate = true
  override var name: String = ""
    set(next) { field = next; needsUpdate = true }
  override var size: Double = 24.0
  override var tintColor: Double = -1.0
    set(next) { field = next; needsUpdate = true }
  override var accessibilityLabel: String = ""
    set(next) { field = next; needsUpdate = true }

  override fun afterUpdate() {
    nativeState.afterUpdate()
    if (!needsUpdate) return
    needsUpdate = false
    val id = if (name.isEmpty()) 0 else drawableId(image.context, name)
    if (id == 0) image.setImageDrawable(null) else image.setImageResource(id)
    val material = controlContext(image)
    val tint = themeTint(tintColor)
      ?: MaterialColors.getColor(material, com.google.android.material.R.attr.colorOnSurface, 0)
    image.imageTintList = ColorStateList.valueOf(tint)
    // A glyph without a label is decoration, as the text beside it says what it means.
    image.contentDescription = accessibilityLabel.ifEmpty { null }
    image.importantForAccessibility =
      if (accessibilityLabel.isEmpty()) View.IMPORTANT_FOR_ACCESSIBILITY_NO else View.IMPORTANT_FOR_ACCESSIBILITY_YES
    hosted.invalidate()
  }

  companion object : HybridControlIconSpec.Companion {
    override fun constructor(): HybridControlIcon =
      HybridControlIcon(HostedContent(), ImageView(AndroidHost.context))
  }
}

/**
 * Yoga lays the pages side by side, each as wide as the pager; this view scrolls between them
 * with a horizontal drag and settles on one page, like Material's HorizontalPager.
 */
private class PagerViewGroup(context: Context) : NitroViewGroup(context) {
  private val strandedLayout = StrandedLayout(this)

  override fun requestLayout() {
    super.requestLayout()
    // The constructor runs before this property is set.
    @Suppress("SENSELESS_COMPARISON")
    if (strandedLayout != null) strandedLayout.requested()
  }

  var page = 0
  var onSettle: ((Int) -> Unit)? = null
  private val scroller = OverScroller(context)
  private val config = ViewConfiguration.get(context)
  private var velocity: VelocityTracker? = null
  private var downX = 0f
  private var downY = 0f
  private var lastX = 0f
  private var dragging = false
  private var laidOutWidth = 0

  private val lastPage get() = (childCount - 1).coerceAtLeast(0)

  override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
    super.onLayout(changed, l, t, r, b)
    if (width != laidOutWidth) {
      laidOutWidth = width
      scroller.forceFinished(true)
      scrollTo(page.coerceIn(0, lastPage) * width, 0)
    }
  }

  /** Scrolls to `target` when JavaScript asks for it. */
  fun show(target: Int) {
    if (target == page) return
    page = target
    if (width > 0) animateTo(target)
  }

  private fun animateTo(target: Int) {
    scroller.forceFinished(true)
    scroller.startScroll(scrollX, 0, target.coerceIn(0, lastPage) * width - scrollX, 0, 300)
    postInvalidateOnAnimation()
  }

  override fun computeScroll() {
    if (scroller.computeScrollOffset()) {
      scrollTo(scroller.currX, 0)
      postInvalidateOnAnimation()
    }
  }

  // The canvas is in scrolled coordinates here, so only the shown page is drawn.
  override fun dispatchDraw(canvas: Canvas) {
    val save = canvas.save()
    canvas.clipRect(scrollX, 0, scrollX + width, height)
    super.dispatchDraw(canvas)
    canvas.restoreToCount(save)
  }

  private fun track(event: MotionEvent) {
    val tracker = velocity ?: VelocityTracker.obtain().also { velocity = it }
    tracker.addMovement(event)
  }

  private fun startDrag(x: Float) {
    dragging = true
    lastX = x
    scroller.forceFinished(true)
    parent?.requestDisallowInterceptTouchEvent(true)
  }

  override fun onInterceptTouchEvent(event: MotionEvent): Boolean {
    track(event)
    when (event.actionMasked) {
      MotionEvent.ACTION_DOWN -> {
        downX = event.x
        downY = event.y
        lastX = event.x
        dragging = false
        // A touch during the settle animation catches the page.
        if (!scroller.isFinished) startDrag(event.x)
      }
      MotionEvent.ACTION_MOVE -> {
        val dx = abs(event.x - downX)
        if (!dragging && dx > config.scaledTouchSlop && dx > abs(event.y - downY)) startDrag(event.x)
      }
      MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> if (!dragging) recycle()
    }
    return dragging
  }

  override fun onTouchEvent(event: MotionEvent): Boolean {
    track(event)
    when (event.actionMasked) {
      MotionEvent.ACTION_DOWN -> {
        downX = event.x
        downY = event.y
        lastX = event.x
      }
      MotionEvent.ACTION_MOVE -> {
        val dx = abs(event.x - downX)
        if (!dragging && dx > config.scaledTouchSlop && dx > abs(event.y - downY)) startDrag(event.x)
        if (dragging) {
          val next = (scrollX + (lastX - event.x)).roundToInt().coerceIn(0, lastPage * width)
          scrollTo(next, 0)
          lastX = event.x
        }
      }
      MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
        if (dragging) settle(event.actionMasked == MotionEvent.ACTION_UP)
        dragging = false
        recycle()
      }
    }
    return true
  }

  private fun settle(flung: Boolean) {
    if (width == 0) return
    val tracker = velocity
    tracker?.computeCurrentVelocity(1000)
    val speed = if (flung) tracker?.xVelocity ?: 0f else 0f
    val nearest = (scrollX.toFloat() / width).roundToInt()
    val target = when {
      speed < -config.scaledMinimumFlingVelocity * 4 -> (scrollX / width) + 1
      speed > config.scaledMinimumFlingVelocity * 4 -> (scrollX + width - 1) / width - 1
      else -> nearest
    }.coerceIn(0, lastPage)
    animateTo(target)
    if (target != page) {
      page = target
      onSettle?.invoke(target)
    }
  }

  private fun recycle() {
    velocity?.recycle()
    velocity = null
  }
}

/** Pages its children side by side and reports the page a swipe settles on. */
class HybridControlPager
private constructor(override val nativeState: ViewState, private val pager: PagerViewGroup) :
  HybridControlPagerSpec(), NativeView, ViewOperations by nativeState {
  init {
    nativeState.bind(this)
    pager.onSettle = { page -> onIndexChange?.callSync(page.toDouble()) }
  }

  override var index: Double = 0.0
    set(next) { field = next; pager.show(next.toInt()) }
  override var onIndexChange: Callback<(index: Double) -> Unit>? = null

  companion object : HybridControlPagerSpec.Companion {
    override fun constructor(): HybridControlPager =
      PagerViewGroup(AndroidHost.context).let { HybridControlPager(ViewState(it), it) }
  }
}

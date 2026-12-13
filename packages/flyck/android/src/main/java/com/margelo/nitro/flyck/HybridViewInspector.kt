package com.margelo.nitro.flyck

import android.annotation.SuppressLint
import android.content.pm.ApplicationInfo
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.view.MotionEvent
import android.view.View
import android.view.ViewConfiguration
import android.view.ViewGroup
import android.widget.Button
import android.widget.CompoundButton
import android.widget.ImageView
import android.widget.TextView
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.Promise
import com.margelo.nitro.core.callAndForget
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.HybridViewSpec
import com.margelo.nitro.renderer.NativeView
import kotlin.math.abs

/** The longest accessibility text the inspector hands to JavaScript. */
private const val MAX_ACCESSIBILITY_TEXT = 80

/**
 * A transparent layer over the activity's window that takes one tap instead of the app and reports
 * where it landed, in density-independent pixels. A drag is not a tap and is ignored. Main thread only.
 */
@SuppressLint("ViewConstructor")
private class TapCaptureLayer(context: android.content.Context, var onTap: ((Float, Float) -> Unit)?) :
  View(context) {
  private val slop = ViewConfiguration.get(context).scaledTouchSlop
  private var downX = 0f
  private var downY = 0f

  init {
    contentDescription = null
    importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO
  }

  @SuppressLint("ClickableViewAccessibility")
  override fun onTouchEvent(event: MotionEvent): Boolean {
    when (event.actionMasked) {
      MotionEvent.ACTION_DOWN -> {
        downX = event.x
        downY = event.y
      }
      MotionEvent.ACTION_UP -> {
        if (abs(event.x - downX) <= slop && abs(event.y - downY) <= slop) {
          val origin = IntArray(2).also { getLocationInWindow(it) }
          val density = resources.displayMetrics.density
          val callback = onTap
          onTap = null
          (parent as? ViewGroup)?.removeView(this)
          callback?.invoke((origin[0] + event.x) / density, (origin[1] + event.y) / density)
        }
      }
    }
    // Every touch stops here, so the app underneath never sees the picking tap.
    return true
  }
}

/** The one capture waiting for a tap, across every runtime. Main thread only. */
private object TapCaptures {
  var current: TapCaptureLayer? = null

  fun stop(layer: TapCaptureLayer) {
    layer.onTap = null
    (layer.parent as? ViewGroup)?.removeView(layer)
    if (current === layer) current = null
  }
}

private fun windowRect(view: View): IntArray {
  val origin = IntArray(2).also { view.getLocationInWindow(it) }
  return intArrayOf(origin[0], origin[1], origin[0] + view.width, origin[1] + view.height)
}

/**
 * The frontmost visible view under a point in window pixels. Children are searched last-drawn
 * first; elevation reordering is not followed. It reaches views that take no touches, such as text
 * and images, since those are what a developer points at.
 */
private fun deepestView(x: Int, y: Int, view: View): View? {
  // A capture started since the tap is not part of the app.
  if (view is TapCaptureLayer) return null
  if (view.visibility != View.VISIBLE || view.alpha <= 0.01f) return null
  val rect = windowRect(view)
  if (x < rect[0] || x >= rect[2] || y < rect[1] || y >= rect[3]) return null
  if (view is ViewGroup) {
    for (index in view.childCount - 1 downTo 0) {
      deepestView(x, y, view.getChildAt(index))?.let { return it }
    }
  }
  return view
}

private fun clipped(text: CharSequence?): String? {
  if (text.isNullOrEmpty()) return null
  val value = text.toString()
  return if (value.length > MAX_ACCESSIBILITY_TEXT) value.substring(0, MAX_ACCESSIBILITY_TEXT) else value
}

@Suppress("DEPRECATION")
private fun describe(view: View): InspectedNativeView {
  val attached = view.isAttachedToWindow
  val density = view.resources.displayMetrics.density.toDouble()
  val rect = if (attached) windowRect(view) else intArrayOf(0, 0, 0, 0)
  // The node includes what an accessibility delegate adds, such as the button role `setElement` gives.
  val info = view.createAccessibilityNodeInfo()
  val secure = info.isPassword
  val className = info.className?.toString() ?: view.javaClass.name
  val role =
    when {
      className == Button::class.java.name || view is Button || view is CompoundButton -> "button"
      Build.VERSION.SDK_INT >= Build.VERSION_CODES.P && info.isHeading -> "header"
      view is ImageView -> "image"
      view is TextView -> "text"
      else -> "none"
    }
  // A field's own text is what was typed; only a description or read-only text is a label.
  val label =
    if (secure) null else clipped(info.contentDescription) ?: if (info.isEditable) null else clipped(info.text)
  val hint = if (!secure && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) clipped(info.hintText) else null
  val element =
    view.importantForAccessibility == View.IMPORTANT_FOR_ACCESSIBILITY_YES ||
      ((info.isFocusable || info.isClickable) && label != null)
  if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) info.recycle()
  return InspectedNativeView(
    attached = attached,
    frame =
      InspectedFrame(
        rect[0] / density,
        rect[1] / density,
        (rect[2] - rect[0]) / density,
        (rect[3] - rect[1]) / density,
      ),
    nativeClass = view.javaClass.name,
    hidden = view.visibility != View.VISIBLE,
    alpha = view.alpha.toDouble(),
    accessibility = InspectedAccessibility(element, label, hint, role, secure),
  )
}

class HybridViewInspector : HybridViewInspectorSpec() {
  private val main = Handler(Looper.getMainLooper())

  private fun debuggable() =
    (AndroidHost.context.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE) != 0

  override fun captureTap(onTap: Callback<(point: TapPoint) -> Unit>): TapCaptureSubscription {
    if (!debuggable()) {
      val noop: Callback<() -> Unit> = Callback.native { Unit }
      return TapCaptureSubscription(noop)
    }
    // Written and read on the main thread only.
    var layer: TapCaptureLayer? = null
    val stop = {
      main.post {
        layer?.let { TapCaptures.stop(it) }
        layer = null
      }
      Unit
    }
    // Also removed when this runtime closes, so a reload leaves no layer taking taps.
    val dispose = RuntimeListeners.add(stop)
    main.post {
      val activity = runCatching { AndroidHost.activity }.getOrNull() ?: return@post
      val root = activity.window.decorView as? ViewGroup ?: return@post
      TapCaptures.current?.let { TapCaptures.stop(it) }
      val next =
        TapCaptureLayer(activity) { x, y ->
          layer = null
          TapCaptures.current = null
          dispose()
          onTap.callAndForget(TapPoint(x.toDouble(), y.toDouble()))
        }
      layer = next
      TapCaptures.current = next
      root.addView(next, ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
      next.bringToFront()
    }
    val remove: Callback<() -> Unit> =
      Callback.native {
        dispose()
        Unit
      }
    return TapCaptureSubscription(remove)
  }

  override fun hitTest(x: Double, y: Double, candidates: Array<HybridViewSpec>): Promise<InspectedHit> {
    val promise = Promise<InspectedHit>()
    if (!debuggable()) {
      promise.resolve(InspectedHit(-1.0, null, null))
      return promise
    }
    val views = candidates.map { (it as? NativeView)?.nativeState?.view }
    main.post {
      val none = InspectedHit(-1.0, null, null)
      val activity = runCatching { AndroidHost.activity }.getOrNull()
      val root = activity?.window?.decorView
      if (root == null) {
        promise.resolve(none)
        return@post
      }
      val density = root.resources.displayMetrics.density
      val hit = deepestView((x * density).toInt(), (y * density).toInt(), root)
      if (hit == null) {
        promise.resolve(none)
        return@post
      }
      // Walk out from the hit view: the first candidate on the way is the innermost holding it.
      var current: View? = hit
      while (current != null) {
        val view = current
        val index = views.indexOfFirst { it != null && it === view && it.isAttachedToWindow }
        if (index >= 0) {
          promise.resolve(InspectedHit(index.toDouble(), describe(hit), describe(view)))
          return@post
        }
        current = view.parent as? View
      }
      promise.resolve(InspectedHit(-1.0, describe(hit), null))
    }
    return promise
  }

  companion object : HybridViewInspectorSpec.Companion {
    override fun constructor() = HybridViewInspector()
  }
}

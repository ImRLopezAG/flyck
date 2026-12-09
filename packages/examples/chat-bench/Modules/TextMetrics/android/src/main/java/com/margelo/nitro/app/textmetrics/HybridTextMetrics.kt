package com.margelo.nitro.app.textmetrics

import android.text.TextUtils
import android.util.TypedValue
import android.view.View
import android.view.ViewGroup
import android.widget.TextView
import com.margelo.nitro.renderer.AndroidHost
import kotlin.math.ceil

/**
 * Measures text with a TextView set up like NitroUIRenderer's `<Text>` (font size in sp, no font
 * padding, tail ellipsis, no line limit), so a height measured here is the height `<Text>` lays out.
 */
class HybridTextMetrics : HybridTextMetricsSpec() {
  private val label: TextView by lazy {
    TextView(AndroidHost.context).apply {
      includeFontPadding = false
      ellipsize = TextUtils.TruncateAt.END
      maxLines = Int.MAX_VALUE
      setPadding(0, 0, 0, 0)
      // setText on a measured TextView asks its layout params whether to relayout.
      layoutParams = ViewGroup.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT)
    }
  }

  private val density: Float get() = AndroidHost.context.resources.displayMetrics.density

  override val windowWidth: Double
    get() = AndroidHost.context.resources.displayMetrics.widthPixels / density.toDouble()

  override fun heights(texts: Array<String>, fontSize: Double, width: Double): DoubleArray {
    val density = density
    label.setTextSize(TypedValue.COMPLEX_UNIT_SP, fontSize.toFloat())
    // The layout engine hands TextView an at-most width rounded up to whole pixels.
    val widthSpec = View.MeasureSpec.makeMeasureSpec(ceil(width * density).toInt(), View.MeasureSpec.AT_MOST)
    val heightSpec = View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED)
    return DoubleArray(texts.size) { index ->
      label.text = texts[index]
      label.measure(widthSpec, heightSpec)
      label.measuredHeight / density.toDouble()
    }
  }

  companion object : HybridTextMetricsSpec.Companion {
    override fun constructor() = HybridTextMetrics()
  }
}

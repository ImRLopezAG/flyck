package com.margelo.nitro.flyck_markdown

import android.content.Intent
import android.graphics.Typeface
import android.net.Uri
import android.os.Build
import android.text.SpannableStringBuilder
import android.text.Spanned
import android.text.method.LinkMovementMethod
import android.text.style.BackgroundColorSpan
import android.text.style.RelativeSizeSpan
import android.text.style.StrikethroughSpan
import android.text.style.StyleSpan
import android.text.style.TypefaceSpan
import android.text.style.URLSpan
import android.util.TypedValue
import android.view.View
import android.view.ViewGroup
import android.widget.TextView
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.LayoutNode
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState
import kotlin.math.ceil

class HybridMarkdownText private constructor(
  override val nativeState: ViewState,
  private val label: TextView,
) : HybridMarkdownTextSpec(), NativeView, ViewOperations by nativeState {
  init { nativeState.bind(this) }

  private var dirty = true
  override var runs: Array<MarkdownRun> = emptyArray()
    set(value) { field = value; dirty = true }
  override var heading = 0.0
    set(value) { field = value; dirty = true }

  override fun afterUpdate() {
    nativeState.afterUpdate()
    if (!dirty) return
    dirty = false
    val size = if (heading > 0) maxOf(17f, 30f - 2f * heading.toFloat()) else 17f
    label.setTextSize(TypedValue.COMPLEX_UNIT_SP, size)
    if (Build.VERSION.SDK_INT >= 28) label.isAccessibilityHeading = heading > 0
    val text = SpannableStringBuilder()
    var links = false
    for (run in runs) {
      if (run.text.isEmpty()) continue
      val start = text.length
      text.append(run.text)
      fun span(value: Any) = text.setSpan(value, start, text.length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
      val bold = run.bold || heading > 0
      when {
        bold && run.italic -> span(StyleSpan(Typeface.BOLD_ITALIC))
        bold -> span(StyleSpan(Typeface.BOLD))
        run.italic -> span(StyleSpan(Typeface.ITALIC))
      }
      if (run.strike) span(StrikethroughSpan())
      if (run.code) {
        span(TypefaceSpan("monospace"))
        span(RelativeSizeSpan(0.9f))
        span(BackgroundColorSpan((label.currentTextColor and 0xffffff) or 0x18000000))
      }
      if (run.link.isNotEmpty()) {
        val uri = Uri.parse(run.link).normalizeScheme()
        if (uri.scheme in listOf("http", "https") && !uri.host.isNullOrEmpty() && uri.userInfo == null) {
          span(object : URLSpan(uri.toString()) {
            override fun onClick(widget: View) {
              val intent = Intent(Intent.ACTION_VIEW, uri).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
              // The host context can outlive its Activity, and a browser may be unavailable.
              runCatching { widget.context.startActivity(intent) }
            }
          })
          links = true
        }
      }
    }
    label.setTextIsSelectable(!links)
    label.movementMethod = if (links) LinkMovementMethod.getInstance() else android.text.method.ArrowKeyMovementMethod.getInstance()
    label.setText(text, TextView.BufferType.SPANNABLE)
    nativeState.layoutNode.markDirty()
  }

  companion object : HybridMarkdownTextSpec.Companion {
    override fun constructor(): HybridMarkdownText {
      val label = TextView(AndroidHost.context).apply {
        includeFontPadding = false
        setPadding(0, 0, 0, 0)
        layoutParams = ViewGroup.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT)
      }
      val state = ViewState(label, LayoutNode.Measure { width, widthMode, height, heightMode ->
        val density = label.resources.displayMetrics.density
        label.measure(spec(width, widthMode, density), spec(height, heightMode, density))
        LayoutNode.measuredSize(label.measuredWidth / density, label.measuredHeight / density)
      })
      return HybridMarkdownText(state, label)
    }

    private fun spec(value: Float, mode: Int, density: Float): Int {
      if (mode == LayoutNode.MEASURE_UNDEFINED) return View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED)
      val pixels = ceil(value * density).toInt().coerceAtLeast(0)
      return View.MeasureSpec.makeMeasureSpec(pixels, if (mode == LayoutNode.MEASURE_EXACTLY) View.MeasureSpec.EXACTLY else View.MeasureSpec.AT_MOST)
    }
  }
}

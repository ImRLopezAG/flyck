package com.margelo.nitro.app.textmetrics

import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.net.Uri
import android.text.SpannableStringBuilder
import android.text.Spanned
import android.text.TextPaint
import android.text.TextUtils
import android.text.method.LinkMovementMethod
import android.text.style.BackgroundColorSpan
import android.text.style.ClickableSpan
import android.text.style.ForegroundColorSpan
import android.text.style.RelativeSizeSpan
import android.text.style.StrikethroughSpan
import android.text.style.StyleSpan
import android.text.style.TypefaceSpan
import android.util.TypedValue
import android.view.View
import android.view.ViewGroup
import android.widget.TextView
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState

/** The colours a rich text is drawn in, as Android ARGB ints. */
class RichTextPalette(val text: Int, val link: Int, val codeBackground: Int) {
  companion object {
    val MEASURING = RichTextPalette(Color.BLACK, Color.BLACK, Color.TRANSPARENT)
  }
}

/** A link: drawn in the link colour and underlined, and opened in the browser when tapped. */
private class LinkSpan(private val url: String, private val color: Int) : ClickableSpan() {
  override fun onClick(widget: View) {
    val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    runCatching { widget.context.startActivity(intent) }
  }

  override fun updateDrawState(paint: TextPaint) {
    paint.color = color
    paint.isUnderlineText = true
  }
}

/** Builds a rich text's spans and its TextView: the one place both measuring and drawing use. */
object RichTextStyle {
  fun textView(context: Context) =
    TextView(context).apply {
      includeFontPadding = false
      ellipsize = TextUtils.TruncateAt.END
      maxLines = Int.MAX_VALUE
      setPadding(0, 0, 0, 0)
      // setText on a measured TextView asks its layout params whether to relayout.
      layoutParams = ViewGroup.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT)
    }

  fun spanned(runs: Array<RichRun>, palette: RichTextPalette, onLink: ((String) -> Unit)?): Spanned {
    val builder = SpannableStringBuilder()
    for (run in runs) {
      val start = builder.length
      // Inline code sits on a chip: a thin space either side keeps the text off its edges.
      builder.append(if (run.code) " ${run.text} " else run.text)
      val end = builder.length
      if (start == end) continue
      val flags = Spanned.SPAN_EXCLUSIVE_EXCLUSIVE
      when {
        run.bold && run.italic -> builder.setSpan(StyleSpan(Typeface.BOLD_ITALIC), start, end, flags)
        run.bold -> builder.setSpan(StyleSpan(Typeface.BOLD), start, end, flags)
        run.italic -> builder.setSpan(StyleSpan(Typeface.ITALIC), start, end, flags)
      }
      if (run.strike) builder.setSpan(StrikethroughSpan(), start, end, flags)
      if (run.code) {
        builder.setSpan(TypefaceSpan("monospace"), start, end, flags)
        builder.setSpan(RelativeSizeSpan(0.88f), start, end, flags)
        builder.setSpan(BackgroundColorSpan(palette.codeBackground), start, end, flags)
      }
      if (run.link.isNotEmpty()) {
        builder.setSpan(LinkSpan(run.link, palette.link), start, end, flags)
        builder.setSpan(ForegroundColorSpan(palette.link), start, end, flags)
      }
    }
    return builder
  }
}

private fun argb(rgba: Double): Int {
  val value = rgba.toLong()
  return (((value and 0xff) shl 24) or (value ushr 8)).toInt()
}

class HybridRichText private constructor(override val nativeState: ViewState, private val label: TextView) :
  HybridRichTextSpec(), NativeView, ViewOperations by nativeState {
  private var needsUpdate = true

  init {
    nativeState.bind(this)
  }

  override var runs: Array<RichRun> = emptyArray()
    set(next) { field = next; needsUpdate = true }
  override var fontSize: Double = 17.0
    set(next) { field = next; needsUpdate = true }
  override var color: Double = 0x000000ff.toDouble()
    set(next) { field = next; needsUpdate = true }
  override var linkColor: Double = 0x007affff.toDouble()
    set(next) { field = next; needsUpdate = true }
  override var codeBackground: Double = 0x00000014.toDouble()
    set(next) { field = next; needsUpdate = true }

  override fun afterUpdate() {
    nativeState.afterUpdate()
    if (!needsUpdate) return
    needsUpdate = false
    label.setTextSize(TypedValue.COMPLEX_UNIT_SP, fontSize.toFloat())
    label.setTextColor(argb(color))
    val text = RichTextStyle.spanned(runs, RichTextPalette(argb(color), argb(linkColor), argb(codeBackground)), null)
    label.text = text
    val hasLinks = runs.any { it.link.isNotEmpty() }
    if (hasLinks) {
      label.movementMethod = LinkMovementMethod.getInstance()
    } else {
      label.movementMethod = null
    }
    // A tap off a link goes on to the row, as it does on a plain Text.
    label.isClickable = false
    label.isLongClickable = false
    label.isFocusable = false
  }

  companion object : HybridRichTextSpec.Companion {
    override fun constructor(): HybridRichText =
      RichTextStyle.textView(AndroidHost.context).let { HybridRichText(ViewState(it), it) }
  }
}

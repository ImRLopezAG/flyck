package com.margelo.nitro.app.textmetrics

import android.util.Base64
import android.util.TypedValue
import android.view.View
import android.widget.TextView
import com.margelo.nitro.renderer.AndroidHost
import java.io.File
import kotlin.math.ceil
import kotlin.math.min

/**
 * Measures text with a TextView set up like NitroUIRenderer's `<Text>` (font size in sp, no font
 * padding, tail ellipsis, no line limit), so a height measured here is the height `<Text>` lays out.
 * Rich text goes through `RichTextStyle`, which `HybridRichText` draws with, in the same kind of view.
 */
class HybridTextMetrics : HybridTextMetricsSpec() {
  private val label: TextView by lazy { RichTextStyle.textView(AndroidHost.context) }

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

  override fun richSizes(texts: Array<Array<RichRun>>, fontSize: Double, width: Double): Array<TextSize> {
    val density = density
    label.setTextSize(TypedValue.COMPLEX_UNIT_SP, fontSize.toFloat())
    val widthSpec = View.MeasureSpec.makeMeasureSpec(ceil(width * density).toInt(), View.MeasureSpec.AT_MOST)
    val heightSpec = View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED)
    return Array(texts.size) { index ->
      label.text = RichTextStyle.spanned(texts[index], RichTextPalette.MEASURING, null)
      label.measure(widthSpec, heightSpec)
      TextSize(
        ceil(min(label.measuredWidth / density.toDouble(), width)),
        label.measuredHeight / density.toDouble(),
      )
    }
  }

  override fun writeCacheFile(name: String, base64: String): String {
    require(!name.contains('/') && !name.startsWith(".")) { "A cache file's name can't contain a path: $name" }
    val folder = File(AndroidHost.context.cacheDir, "shared").apply { mkdirs() }
    val file = File(folder, name)
    file.writeBytes(Base64.decode(base64, Base64.DEFAULT))
    return file.absolutePath
  }

  companion object : HybridTextMetricsSpec.Companion {
    override fun constructor() = HybridTextMetrics()
  }
}

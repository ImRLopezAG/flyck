package com.margelo.nitro.flyck_notifications

import android.content.Context
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.BitmapShader
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Shader
import android.net.Uri
import android.os.Build
import android.util.Base64
import android.util.Log
import android.util.TypedValue
import android.view.Gravity
import android.widget.RemoteViews
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors
import org.json.JSONArray
import org.json.JSONObject

/**
 * Draws the custom view of a `*.notification.tsx` file as RemoteViews. `notify` renders the file's
 * `expanded` (and `collapsed`) view to the layout JSON widgets use (version 1) and stores it with
 * the request under "view"; this turns each node into one of the small layouts `flyck setup`
 * copies into the app (`res/layout/flyck_nv_*.xml`) and nests them. Node types it doesn't know
 * draw nothing, and a newer layout version posts the standard notification instead.
 */
internal object NotificationViews {
  private const val TAG = "FlyckNotificationViews"
  /** The newest layout version this renderer draws. */
  private const val LAYOUT_VERSION = 1
  private const val MAX_IMAGE_BYTES = 5_000_000
  private const val IMAGE_TIMEOUT_MS = 8_000
  /** The long side of a decoded image, in pixels: RemoteViews travel through a ~1 MB binder. */
  private const val MAX_IMAGE_PIXELS = 512
  /** The width a full-width image is cropped for, in dp: a notification's content width on a phone. */
  private const val WIDE_IMAGE_DP = 320

  val executor = Executors.newSingleThreadExecutor()

  /** A parsed view: the layouts to draw and the theme colours they name. */
  class View(val expanded: JSONObject?, val collapsed: JSONObject?, val palette: JSONObject?)

  /** The stored view, or null when there is none, it is unreadable or it is newer than this renderer. */
  fun parse(json: String?): View? {
    if (json.isNullOrEmpty()) return null
    return runCatching {
      val root = JSONObject(json)
      if (root.optInt("v", 0) > LAYOUT_VERSION) return null
      val view = View(root.optJSONObject("expanded"), root.optJSONObject("collapsed"), root.optJSONObject("palette"))
      if (view.expanded == null && view.collapsed == null) null else view
    }.getOrElse {
      Log.w(TAG, "The notification's view is not a layout.", it)
      null
    }
  }

  /** Every image URL in the view, so they can load before the views are built. */
  fun imageUrls(view: View): Set<String> {
    val found = linkedSetOf<String>()
    fun visit(node: JSONObject?) {
      if (node == null) return
      if (node.optString("type") == "image") node.optString("src").ifEmpty { null }?.let { found.add(it) }
      val children = node.optJSONArray("children") ?: return
      for (index in 0 until children.length()) visit(children.optJSONObject(index))
    }
    visit(view.expanded)
    visit(view.collapsed)
    return found
  }

  /** Loads the view's images, each at most 5 MB, 8 seconds and 512 px; a failed one is left out. Blocks. */
  fun loadImages(context: Context, view: View): Map<String, Bitmap> {
    val images = mutableMapOf<String, Bitmap>()
    for (url in imageUrls(view)) {
      val bitmap = runCatching { load(context, url) }.getOrElse {
        Log.w(TAG, "Could not load the notification image $url", it)
        null
      }
      if (bitmap != null) images[url] = bitmap
    }
    return images
  }

  private fun load(context: Context, source: String): Bitmap? {
    val uri = Uri.parse(source)
    val bytes =
      when (uri.scheme) {
        "http", "https" -> {
          val connection = URL(source).openConnection() as HttpURLConnection
          connection.connectTimeout = IMAGE_TIMEOUT_MS
          connection.readTimeout = IMAGE_TIMEOUT_MS
          try {
            if (connection.responseCode !in 200..299) return null
            readLimited(connection.inputStream)
          } finally {
            connection.disconnect()
          }
        }
        "file", "content", "android.resource" -> context.contentResolver.openInputStream(uri)?.use { readLimited(it) }
        // A bundled image `notificationImage` encoded, such as an avatar the app ships.
        "data" -> dataUrlBytes(source)
        null -> java.io.File(source).takeIf { it.exists() }?.inputStream()?.use { readLimited(it) }
        else -> null
      } ?: return null
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
    if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null
    var sample = 1
    while (maxOf(bounds.outWidth, bounds.outHeight) / (sample * 2) >= MAX_IMAGE_PIXELS) sample *= 2
    return BitmapFactory.decodeByteArray(bytes, 0, bytes.size, BitmapFactory.Options().apply { inSampleSize = sample })
  }

  /** The bytes of a base64 `data:` URL, within the image size limit; null for any other encoding. */
  internal fun dataUrlBytes(source: String): ByteArray? {
    val comma = source.indexOf(',')
    if (comma < 0 || !source.substring(0, comma).endsWith(";base64")) return null
    val bytes = Base64.decode(source.substring(comma + 1), Base64.DEFAULT)
    return bytes.takeIf { it.size <= MAX_IMAGE_BYTES }
  }

  private fun readLimited(input: InputStream): ByteArray? {
    val out = ByteArrayOutputStream()
    val buffer = ByteArray(16 * 1024)
    while (true) {
      val read = input.read(buffer)
      if (read < 0) break
      out.write(buffer, 0, read)
      if (out.size() > MAX_IMAGE_BYTES) return null
    }
    return out.toByteArray()
  }

  /** The RemoteViews of `node`, or null when the app lacks the layouts `flyck setup` copies. */
  fun build(context: Context, node: JSONObject, view: View, images: Map<String, Bitmap>): RemoteViews? {
    val layouts = Layouts.of(context) ?: return null
    return Builder(context, layouts, Colors(context, view.palette), images).node(node, vertical = true)
  }

  /** The layout and id resources `flyck setup` copies into the app, looked up by name. */
  private class Layouts(
    val packageName: String,
    val root: Int,
    val vstack: Int,
    val hstack: Int,
    val text: Int,
    val textBold: Int,
    val image: Int,
    val imageWide: Int,
    val progress: Int,
    val spacerV: Int,
    val spacerH: Int,
  ) {
    companion object {
      private var cached: Layouts? = null

      fun of(context: Context): Layouts? {
        cached?.let { return it }
        val resources = context.resources
        val packageName = context.packageName
        fun layout(name: String) = resources.getIdentifier("flyck_nv_$name", "layout", packageName)
        val root = resources.getIdentifier("flyck_nv_root", "id", packageName)
        val all =
          listOf("vstack", "hstack", "text", "text_bold", "image", "image_wide", "progress", "spacer_v", "spacer_h")
            .map(::layout)
        if (root == 0 || all.any { it == 0 }) {
          Log.w(TAG, "The app lacks the notification view layouts; run flyck setup.")
          return null
        }
        return Layouts(packageName, root, all[0], all[1], all[2], all[3], all[4], all[5], all[6], all[7], all[8])
          .also { cached = it }
      }
    }
  }

  private class Builder(
    val context: Context,
    val layouts: Layouts,
    val colors: Colors,
    val images: Map<String, Bitmap>,
  ) {
    private val density = context.resources.displayMetrics.density
    private fun px(dp: Double) = (dp * density).toInt()

    /** One node; `vertical` is the parent stack's axis, which spacers and spacing follow. */
    fun node(node: JSONObject, vertical: Boolean, lead: Int = 0): RemoteViews? =
      when (node.optString("type")) {
        "vstack", "hstack" -> stack(node, vertical, lead)
        "text" -> text(node, vertical, lead)
        "gauge" -> gauge(node, vertical, lead)
        "spacer" -> RemoteViews(layouts.packageName, if (vertical) layouts.spacerV else layouts.spacerH).also {
          val min = px(node.optDouble("minLength", 0.0))
          if (vertical) it.setViewPadding(layouts.root, 0, min + lead, 0, 0) else it.setViewPadding(layouts.root, min + lead, 0, 0, 0)
        }
        "image" -> image(node, vertical, lead)
        // A link's children draw; the whole notification opens the content's route.
        "link" -> children(node, vertical = true, lead)
        else -> null
      }

    private fun children(node: JSONObject, vertical: Boolean, lead: Int): RemoteViews {
      val stack = RemoteViews(layouts.packageName, if (vertical) layouts.vstack else layouts.hstack)
      if (lead > 0) {
        if (vertical) stack.setViewPadding(layouts.root, 0, lead, 0, 0) else stack.setViewPadding(layouts.root, lead, 0, 0, 0)
      }
      addChildren(stack, node.optJSONArray("children"), vertical, 0.0)
      return stack
    }

    private fun addChildren(stack: RemoteViews, list: JSONArray?, vertical: Boolean, spacing: Double) {
      if (list == null) return
      var first = true
      for (index in 0 until list.length()) {
        val child = list.optJSONObject(index) ?: continue
        val view = node(child, vertical, if (first) 0 else px(spacing)) ?: continue
        stack.addView(layouts.root, view)
        first = false
      }
    }

    private fun stack(node: JSONObject, parentVertical: Boolean, lead: Int): RemoteViews {
      val vertical = node.optString("type") == "vstack"
      val stack = RemoteViews(layouts.packageName, if (vertical) layouts.vstack else layouts.hstack)
      val padding = px(node.optDouble("padding", 0.0))
      // Margins need API 31, so a stack's spacing becomes each later child's leading padding.
      // The lead runs along the parent stack's axis.
      stack.setViewPadding(
        layouts.root,
        padding + if (parentVertical) 0 else lead,
        padding + if (parentVertical) lead else 0,
        padding,
        padding,
      )
      val align = node.optString("align")
      val gravity =
        if (vertical) {
          when (align) {
            "center" -> Gravity.CENTER_HORIZONTAL
            "trailing" -> Gravity.END
            else -> Gravity.START
          }
        } else {
          when (align) {
            "top" -> Gravity.TOP
            "bottom" -> Gravity.BOTTOM
            else -> Gravity.CENTER_VERTICAL
          }
        }
      stack.setInt(layouts.root, "setGravity", gravity)
      colors.apply(stack, layouts.root, "setBackgroundColor", node.optString("background").ifEmpty { null })
      addChildren(stack, node.optJSONArray("children"), vertical, node.optDouble("spacing", 0.0))
      return stack
    }

    private fun text(node: JSONObject, parentVertical: Boolean, lead: Int): RemoteViews {
      val weight = node.optString("weight")
      val font = node.optString("font")
      val bold = weight == "semibold" || weight == "bold" || weight == "heavy" || (weight.isEmpty() && font == "headline")
      val views = RemoteViews(layouts.packageName, if (bold) layouts.textBold else layouts.text)
      views.setTextViewText(layouts.root, node.optString("text"))
      views.setTextViewTextSize(layouts.root, TypedValue.COMPLEX_UNIT_SP, fontSize(font))
      if (node.has("lineLimit")) views.setInt(layouts.root, "setMaxLines", node.getInt("lineLimit"))
      colors.apply(views, layouts.root, "setTextColor", node.optString("color").ifEmpty { null })
      applyLead(views, parentVertical, lead)
      return views
    }

    private fun gauge(node: JSONObject, parentVertical: Boolean, lead: Int): RemoteViews {
      val column = RemoteViews(layouts.packageName, layouts.vstack)
      applyLead(column, parentVertical, lead)
      node.optString("label").ifEmpty { null }?.let { label ->
        val text = RemoteViews(layouts.packageName, layouts.text)
        text.setTextViewText(layouts.root, label)
        text.setTextViewTextSize(layouts.root, TypedValue.COMPLEX_UNIT_SP, 12f)
        colors.apply(text, layouts.root, "setTextColor", "secondary")
        column.addView(layouts.root, text)
      }
      val bar = RemoteViews(layouts.packageName, layouts.progress)
      bar.setProgressBar(layouts.root, 1000, (node.optDouble("value", 0.0) * 1000).toInt().coerceIn(0, 1000), false)
      colors.tint(bar, layouts.root, node.optString("color").ifEmpty { "accent" })
      column.addView(layouts.root, bar)
      return column
    }

    private fun image(node: JSONObject, vertical: Boolean, lead: Int): RemoteViews? {
      val bitmap = images[node.optString("src")] ?: return null
      val width = if (node.has("width")) node.getDouble("width") else null
      val height = if (node.has("height")) node.getDouble("height") else null
      val round = node.optBoolean("round")
      val fit = node.optString("fit") == "fit"
      val wide = width == null && height != null
      val targetWidth = px(width ?: if (wide) WIDE_IMAGE_DP.toDouble() else (height ?: bitmap.width / density.toDouble()))
      val targetHeight = px(height ?: width ?: (bitmap.height / density.toDouble()))
      val drawn = shape(bitmap, targetWidth, targetHeight, round, fit)
      val views = RemoteViews(layouts.packageName, if (wide) layouts.imageWide else layouts.image)
      views.setImageViewBitmap(layouts.root, drawn)
      applyLead(views, vertical, lead)
      return views
    }

    /** Spacing before a child, along its parent stack's axis. */
    private fun applyLead(views: RemoteViews, parentVertical: Boolean, lead: Int) {
      if (lead <= 0) return
      if (parentVertical) views.setViewPadding(layouts.root, 0, lead, 0, 0) else views.setViewPadding(layouts.root, lead, 0, 0, 0)
    }

    /**
     * The bitmap scaled to `width` × `height` px (cropped to fill, or letterboxed to fit), with
     * rounded corners, or clipped to a circle. Capped so the notification stays under the binder limit.
     */
    private fun shape(source: Bitmap, width: Int, height: Int, round: Boolean, fit: Boolean): Bitmap {
      val scale = minOf(1f, MAX_IMAGE_PIXELS.toFloat() / maxOf(width, height))
      val w = maxOf(1, (width * scale).toInt())
      val h = maxOf(1, (height * scale).toInt())
      val out = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
      val canvas = Canvas(out)
      val ratio =
        if (fit) minOf(w.toFloat() / source.width, h.toFloat() / source.height)
        else maxOf(w.toFloat() / source.width, h.toFloat() / source.height)
      val dw = source.width * ratio
      val dh = source.height * ratio
      val shader = BitmapShader(source, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP)
      shader.setLocalMatrix(android.graphics.Matrix().apply {
        setScale(ratio, ratio)
        postTranslate((w - dw) / 2f, (h - dh) / 2f)
      })
      val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { this.shader = shader }
      val bounds = if (fit) RectF((w - dw) / 2f, (h - dh) / 2f, (w + dw) / 2f, (h + dh) / 2f) else RectF(0f, 0f, w.toFloat(), h.toFloat())
      if (round) {
        canvas.drawOval(bounds, paint)
      } else {
        val radius = 8 * density * scale
        canvas.drawRoundRect(bounds, radius, radius, paint)
      }
      return out
    }
  }

  /**
   * Resolves colour names in both schemes: on Android 12 and later the system switches them with
   * dark mode (`setColorInt` with a night value); before, the current mode's colour is set.
   */
  private class Colors(val context: Context, val palette: JSONObject?) {
    private val night =
      (context.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES

    /** The day and night colours of `name`, or null for no colour. */
    fun pair(name: String?): Pair<Int, Int>? {
      if (name == null) return null
      if (name.startsWith("#")) return parseHex(name)?.let { it to it }
      palette?.optJSONObject(name)?.let { entry ->
        val light = value(entry.opt("light"))
        val dark = value(entry.opt("dark"))
        if (light != null && dark != null) return light to dark
      }
      return NAMED[name] ?: NAMED[FALLBACK[name] ?: ""]
    }

    fun apply(views: RemoteViews, id: Int, method: String, name: String?) {
      val (day, dark) = pair(name) ?: return
      if (Build.VERSION.SDK_INT >= 31) views.setColorInt(id, method, day, dark) else views.setInt(id, method, if (night) dark else day)
    }

    fun tint(views: RemoteViews, id: Int, name: String) {
      val (day, dark) = pair(name) ?: return
      if (Build.VERSION.SDK_INT >= 31) {
        views.setColorStateList(
          id,
          "setProgressTintList",
          android.content.res.ColorStateList.valueOf(day),
          android.content.res.ColorStateList.valueOf(dark),
        )
      }
    }

    private fun value(raw: Any?): Int? =
      when (raw) {
        is Number -> rgba(raw.toLong())
        is String -> if (raw.startsWith("#")) parseHex(raw) else NAMED[raw]?.let { if (night) it.second else it.first }
        else -> null
      }

    companion object {
      private fun rgb(day: Long, night: Long) = (day.toInt() or 0xFF000000.toInt()) to (night.toInt() or 0xFF000000.toInt())

      /** Label colours from the Material notification template, and the system tints widgets use. */
      private val NAMED: Map<String, Pair<Int, Int>> =
        mapOf(
          "primary" to rgb(0x1F1F1F, 0xE3E3E3),
          "secondary" to rgb(0x444746, 0xC4C7C5),
          "tertiary" to rgb(0x747775, 0x8E918F),
          "accent" to rgb(0x0B57D0, 0xA8C7FA),
          "red" to rgb(0xFF3B30, 0xFF453A),
          "orange" to rgb(0xFF9500, 0xFF9F0A),
          "yellow" to rgb(0xFFCC00, 0xFFD60A),
          "green" to rgb(0x34C759, 0x30D158),
          "mint" to rgb(0x00C7BE, 0x63E6E2),
          "teal" to rgb(0x30B0C7, 0x40C8E0),
          "cyan" to rgb(0x32ADE6, 0x64D2FF),
          "blue" to rgb(0x007AFF, 0x0A84FF),
          "indigo" to rgb(0x5856D6, 0x5E5CE6),
          "purple" to rgb(0xAF52DE, 0xBF5AF2),
          "pink" to rgb(0xFF2D55, 0xFF375F),
          "brown" to rgb(0xA2845E, 0xAC8E68),
          "gray" to rgb(0x8E8E93, 0x8E8E93),
        )

      /** Theme colours without a palette entry, and system names `defineTheme` may leave. */
      private val FALLBACK =
        mapOf(
          "theme.text" to "primary",
          "theme.secondaryText" to "secondary",
          "theme.border" to "tertiary",
          "theme.primary" to "accent",
          "theme.notification" to "red",
          "label" to "primary",
          "secondaryLabel" to "secondary",
          "onSurface" to "primary",
          "onSurfaceVariant" to "secondary",
          "systemBlue" to "blue",
          "systemRed" to "red",
        )

      fun rgba(value: Long): Int {
        val r = (value shr 24) and 0xFF
        val g = (value shr 16) and 0xFF
        val b = (value shr 8) and 0xFF
        val a = value and 0xFF
        return Color.argb(a.toInt(), r.toInt(), g.toInt(), b.toInt())
      }

      fun parseHex(text: String): Int? {
        val digits = text.removePrefix("#")
        val value = digits.toLongOrNull(16) ?: return null
        return when (digits.length) {
          6 -> rgba((value shl 8) or 0xFF)
          8 -> rgba(value)
          else -> null
        }
      }
    }
  }

  private fun fontSize(name: String?): Float =
    when (name) {
      "largeTitle" -> 28f
      "title" -> 22f
      "title2" -> 20f
      "title3" -> 18f
      "headline" -> 15f
      "callout" -> 15f
      "subheadline" -> 14f
      "footnote" -> 13f
      "caption" -> 12f
      "caption2" -> 11f
      else -> 14f
    }
}

package com.margelo.nitro.flyck_ui

import com.margelo.nitro.flyck.*

import android.annotation.SuppressLint
import android.content.Context
import android.content.res.ColorStateList
import android.graphics.Color
import android.view.ContextThemeWrapper
import android.view.MotionEvent
import android.view.View
import com.margelo.nitro.core.callSync
import com.google.android.material.button.MaterialButton
import com.google.android.material.button.MaterialButtonToggleGroup
import com.google.android.material.progressindicator.CircularProgressIndicatorSpec
import com.google.android.material.progressindicator.IndeterminateDrawable
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.NitroViewGroup
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState

private val material: Context
  get() = controlContext()

/** Whether `view` shows the dark scheme now. */
private fun nightOf(view: View): Int = when (ControlTheme.dark) {
  // A scheme the app forces wins, so a control that was off screen during the switch still sees it.
  true -> android.content.res.Configuration.UI_MODE_NIGHT_YES
  false -> android.content.res.Configuration.UI_MODE_NIGHT_NO
  null -> schemeContext(view).resources.configuration.uiMode and android.content.res.Configuration.UI_MODE_NIGHT_MASK
}

/**
 * Material's theme for the colour scheme `view` shows now. A view's own context keeps the theme it was
 * built with, so after a light/dark switch it would still resolve the old scheme's colours.
 */
internal fun currentMaterial(view: View): Context = controlContext(view)

/**
 * Calls `restyle` when `view` attaches to a window with another colour scheme. A light/dark switch
 * recreates the Activity and moves the existing views into the new one, so their colours must be
 * resolved again.
 */
internal fun onSchemeChange(view: View, restyle: () -> Unit) {
  // The theme reports each scheme change too, to the controls in a window: an app that forces light
  // or dark switches without every control being moved into a new window. The listener, which the
  // view owns, is the only strong holder of `restyle`.
  var night = nightOf(view)
  // The theme calls this wrapper, not `restyle`, so a control restyled while attached records the
  // scheme it now shows; otherwise one detached after a switch and reattached after switching back
  // would compare against the scheme it was built with and keep the stale colours.
  val tracked: () -> Unit = {
    night = nightOf(view)
    restyle()
  }
  val listener = object : View.OnAttachStateChangeListener {
    // The listener holds the wrapper strongly; the theme's registry only holds it weakly.
    val restyleNow = tracked

    override fun onViewAttachedToWindow(attached: View) {
      ControlTheme.attached(attached, restyleNow)
      if (nightOf(attached) == night) return
      restyleNow()
    }

    override fun onViewDetachedFromWindow(detached: View) = ControlTheme.detached(detached)
  }
  view.addOnAttachStateChangeListener(listener)
  if (view.isAttachedToWindow) ControlTheme.attached(view, tracked)
}

/** A drawable resource by name: the app's own, then a bundled Material symbol, then Android's. */
internal fun drawableId(context: Context, name: String): Int {
  val own = context.resources.getIdentifier(name, "drawable", context.packageName)
  if (own != 0) return own
  // Material symbol names, with or without the old `ic_` prefix, and the SF Symbol names apps share
  // with iOS, resolve to the bundled Material Symbols outlines before Android's own faded bitmaps.
  val symbol = name.removePrefix("ic_").let { SYMBOL_ALIASES[it] ?: it }
  val bundled = context.resources.getIdentifier("flyck_symbol_$symbol", "drawable", context.packageName)
  return if (bundled != 0) bundled else context.resources.getIdentifier(name, "drawable", "android")
}

/** SF Symbol and old Android names that share a bundled Material symbol. */
private val SYMBOL_ALIASES = mapOf(
  "trash" to "delete", "menu_delete" to "delete", "gearshape" to "settings", "plus" to "add",
  "input_add" to "add", "xmark" to "close", "cart" to "shopping_cart", "menu_share" to "share",
  "square.and.arrow.up" to "share", "pencil" to "edit", "menu_edit" to "edit", "magnifyingglass" to "search",
  "menu_search" to "search", "ellipsis" to "more_vert", "menu_more" to "more_vert", "checkmark" to "check",
  "bell" to "notifications", "envelope" to "mail", "phone" to "call", "menu_call" to "call",
  "camera" to "photo_camera", "menu_camera" to "photo_camera", "photo" to "image", "menu_gallery" to "image",
  "heart" to "favorite", "house" to "home", "lock.fill" to "lock", "eye" to "visibility",
  "eye.slash" to "visibility_off", "bold" to "format_bold", "italic" to "format_italic",
  "arrow.clockwise" to "refresh", "clock" to "schedule", "paperplane" to "send", "doc.on.doc" to "content_copy",
  "play.fill" to "play_arrow", "pause.fill" to "pause", "forward.fill" to "skip_next", "backward.fill" to "skip_previous",
  "star.fill" to "star", "btn_star" to "star", "archivebox" to "archive", "menu_mapmode" to "map",
  "safari" to "explore", "menu_compass" to "explore",
)

/** A MaterialButton; with menu entries it opens them in a Material menu instead of calling `onPress`. */
class HybridControlButton
private constructor(private val hosted: HostedContent, private val button: MaterialButton) :
  HybridControlButtonSpec(), NativeView, ViewOperations by hosted.state {
  override val nativeState: ViewState = hosted.state

  init {
    nativeState.bind(this)
    hosted.host(button)
    button.setOnClickListener {
      if (menu.isEmpty()) onPress?.callSync()
      else showActionMenu(button, menu, open = { onMenuOpen?.callSync() }) { onMenuSelect?.callSync(it.toDouble()) }
    }
    pressIn(button) { onPressIn?.callSync() }
    onSchemeChange(button) {
      needsUpdate = true
      applyProps()
    }
  }

  // Props arrive one at a time; the button is restyled once after each update.
  private var needsUpdate = true
  override var title: String = ""
    set(value) { field = value; needsUpdate = true }
  override var icon: String? = null
    set(value) { field = value; needsUpdate = true }
  override var iconOnly: Boolean = false
    set(value) { field = value; needsUpdate = true }
  override var role: String = "normal"
    set(value) { field = value; needsUpdate = true }
  override var size: String = "medium"
    set(value) { field = value; needsUpdate = true }
  override var variant: String = ""
    set(value) { field = value; needsUpdate = true }
  override var disabled: Boolean = false
    set(value) { field = value; needsUpdate = true }
  override var loading: Boolean = false
    set(value) { field = value; needsUpdate = true }
  override var tintColor: Double = -1.0
    set(value) { field = value; needsUpdate = true }
  override var menu: Array<ControlMenuAction> = emptyArray()
    set(value) { field = value; needsUpdate = true }
  override var onPress: com.margelo.nitro.core.Callback<() -> Unit>? = null
  override var onPressIn: com.margelo.nitro.core.Callback<() -> Unit>? = null
  override var onMenuOpen: com.margelo.nitro.core.Callback<() -> Unit>? = null
  override var onMenuSelect: com.margelo.nitro.core.Callback<(index: Double) -> Unit>? = null

  override fun afterUpdate() {
    nativeState.afterUpdate()
    applyProps()
  }

  private fun applyProps() {
    if (!needsUpdate) return
    needsUpdate = false
    button.text = if (iconOnly) "" else title
    button.contentDescription = title
    button.isEnabled = !disabled && !loading
    button.icon = when {
      loading -> IndeterminateDrawable.createCircularDrawable(
        button.context,
        CircularProgressIndicatorSpec(button.context, null).apply {
          indicatorSize = (18 * density).toInt()
          // A loading button is disabled, so its spinner takes the disabled label's colour.
          indicatorColors = intArrayOf(
            withAlpha(themeColor(currentMaterial(button), com.google.android.material.R.attr.colorOnSurface), 0.38f),
          )
        },
      )
      else -> icon?.let { drawableId(button.context, it) }?.takeIf { it != 0 }?.let { button.context.getDrawable(it) }
    }
    button.iconPadding = if (iconOnly) 0 else (8 * density).toInt()
    if (iconOnly) {
      // An icon button is a circle around its centred icon, as Material's filled icon button is.
      button.iconGravity = MaterialButton.ICON_GRAVITY_TEXT_START
      button.setPadding(0, 0, 0, 0)
      button.insetTop = 0
      button.insetBottom = 0
      button.minWidth = 0
      button.minimumWidth = 0
      button.cornerRadius = (100 * density).toInt()
    }
    button.textSize = when (size) {
      "small" -> 12f
      "large" -> 16f
      else -> 14f
    }
    // The default is tonal, matching iOS's tinted default; a cancel button is a text button.
    val style = variant.ifEmpty { if (role == "cancel") "text" else "tonal" }
    applyVariant(button, style, role, themeTint(tintColor))
    hosted.invalidate()
  }

  private val density get() = button.resources.displayMetrics.density

  companion object : HybridControlButtonSpec.Companion {
    override fun constructor(): HybridControlButton = HybridControlButton(HostedContent(), MaterialButton(material))
  }
}

/** The theme's tint from its 0xRRGGBBAA number as ARGB, or null for Material's own primary. */
internal fun themeTint(rgba: Double): Int? = if (rgba < 0) null else ViewState.colorToArgb(rgba)

/** `color` at `alpha` (0 to 1). */
private fun withAlpha(color: Int, alpha: Float): Int = (color and 0x00FFFFFF) or ((alpha * 255).toInt() shl 24)

/**
 * Material 3's colours for each variant, as state lists, so a disabled button shows the 12%
 * container and 38% label and each style ripples in its own colour. A destructive button takes
 * the error roles. Set on the one button so its listeners survive the change.
 */
private fun applyVariant(button: MaterialButton, variant: String, role: String, tint: Int?) {
  val context = currentMaterial(button)
  fun color(id: Int) = themeColor(context, id)
  val destructive = role == "destructive"
  // The theme's own primary, as every other control takes it; the seeded scheme gives the rest.
  val primary = tint ?: color(androidx.appcompat.R.attr.colorPrimary)
  val accent = if (destructive) color(androidx.appcompat.R.attr.colorError) else primary
  val onAccent = color(if (destructive) com.google.android.material.R.attr.colorOnError else com.google.android.material.R.attr.colorOnPrimary)
  val onSurface = color(com.google.android.material.R.attr.colorOnSurface)
  val disabled = intArrayOf(-android.R.attr.state_enabled)
  val enabled = intArrayOf()
  fun states(off: Int, on: Int) = ColorStateList(arrayOf(disabled, enabled), intArrayOf(off, on))
  val disabledLabel = withAlpha(onSurface, 0.38f)
  val disabledContainer = withAlpha(onSurface, 0.12f)
  val (background, label) = when (variant) {
    "text", "bar", "outlined" -> Color.TRANSPARENT to accent
    "tonal" -> if (destructive) {
      color(com.google.android.material.R.attr.colorErrorContainer) to color(com.google.android.material.R.attr.colorOnErrorContainer)
    } else {
      color(com.google.android.material.R.attr.colorSecondaryContainer) to color(com.google.android.material.R.attr.colorOnSecondaryContainer)
    }
    else -> accent to onAccent
  }
  val transparent = background == Color.TRANSPARENT
  button.backgroundTintList = states(if (transparent) Color.TRANSPARENT else disabledContainer, background)
  button.setTextColor(states(disabledLabel, label))
  button.iconTint = states(disabledLabel, label)
  button.rippleColor = ColorStateList.valueOf(withAlpha(label, 0.16f))
  if (variant == "outlined") {
    button.strokeWidth = button.resources.displayMetrics.density.toInt().coerceAtLeast(1)
    button.strokeColor = states(disabledContainer, color(com.google.android.material.R.attr.colorOutline))
  } else {
    button.strokeWidth = 0
  }
  button.elevation = 0f
}

/** Reports touch-down without consuming it, so the click and any scrolling parent still get the touch. */
@SuppressLint("ClickableViewAccessibility")
private fun pressIn(view: View, onDown: () -> Unit) {
  view.setOnTouchListener { _, event ->
    if (event.actionMasked == MotionEvent.ACTION_DOWN && view.isEnabled) onDown()
    false
  }
}

/** A MaterialButtonToggleGroup with one outlined button per segment, sized by Yoga. */
class HybridControlSegmented
private constructor(private val hosted: HostedContent, private val group: MaterialButtonToggleGroup) :
  HybridControlSegmentedSpec(), NativeView, ViewOperations by hosted.state {
  override val nativeState: ViewState = hosted.state
  // Set while native code changes the checked button, so only the user's taps reach `onChange`.
  private var applying = false

  init {
    nativeState.bind(this)
    group.isSingleSelection = true
    group.isSelectionRequired = true
    group.addOnButtonCheckedListener { _, id, checked ->
      weighSegments()
      if (checked && !applying) onChange?.callSync(group.indexOfChild(group.findViewById(id)).toDouble())
    }
    // A button group's measure resets its buttons' layout params, which requests a layout; measured
    // again after each layout it would never settle. Its height is final once Yoga sizes it.
    hosted.host(group, remeasureAfterLayout = false)
    onSchemeChange(group) {
      // Outlined segments take their colours when they are built, so build them again.
      rebuild = true
      needsUpdate = true
      applyProps()
    }
  }

  private var rebuild = false

  /** The checked label is medium and the others regular, so the choice reads strongest. */
  private fun weighSegments() {
    for (child in 0 until group.childCount) {
      val segment = group.getChildAt(child) as MaterialButton
      segment.typeface = android.graphics.Typeface.create(if (segment.isChecked) "sans-serif-medium" else "sans-serif", android.graphics.Typeface.NORMAL)
    }
  }

  private var needsUpdate = true
  override var segments: Array<String> = emptyArray()
    set(value) { field = value; needsUpdate = true }
  override var selectedIndex: Double = 0.0
    set(value) { field = value; needsUpdate = true }
  override var disabled: Boolean = false
    set(value) { field = value; needsUpdate = true }
  override var tintColor: Double = -1.0
    set(value) { field = value; needsUpdate = true }
  override var onChange: com.margelo.nitro.core.Callback<(index: Double) -> Unit>? = null

  override fun afterUpdate() {
    nativeState.afterUpdate()
    applyProps()
  }

  private fun applyProps() {
    if (!needsUpdate) return
    needsUpdate = false
    applying = true
    val titles = (0 until group.childCount).map { (group.getChildAt(it) as MaterialButton).text.toString() }
    if (rebuild || titles != segments.toList()) {
      rebuild = false
      group.removeAllViews()
      val context = currentMaterial(group)
      segments.forEachIndexed { index, title ->
        val button = MaterialButton(context, null, com.google.android.material.R.attr.materialButtonOutlinedStyle)
        // Generated ids: a fixed small id can equal a fragment container's id and capture its screen.
        button.id = View.generateViewId()
        button.text = title
        // Equal segments that share the row's width.
        group.addView(button, android.widget.LinearLayout.LayoutParams(0, android.view.ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
      }
      hosted.invalidate()
    }
    val index = selectedIndex.toInt()
    if (index in segments.indices && index < group.childCount) group.check(group.getChildAt(index).id) else group.clearChecked()
    for (child in 0 until group.childCount) group.getChildAt(child).isEnabled = !disabled
    // Checked segments take the palette's secondaryContainer and its label, as Material's do.
    val context = currentMaterial(group)
    val container = themeColor(context, com.google.android.material.R.attr.colorSecondaryContainer)
    val onContainer = themeColor(context, com.google.android.material.R.attr.colorOnSecondaryContainer)
    val onSurface = themeColor(context, com.google.android.material.R.attr.colorOnSurface)
    val checked = intArrayOf(android.R.attr.state_checked)
    for (child in 0 until group.childCount) {
      val segment = group.getChildAt(child) as MaterialButton
      segment.backgroundTintList = ColorStateList(arrayOf(checked, intArrayOf()), intArrayOf(container, Color.TRANSPARENT))
      segment.setTextColor(ColorStateList(arrayOf(checked, intArrayOf()), intArrayOf(onContainer, onSurface)))
    }
    weighSegments()
    applying = false
  }

  companion object : HybridControlSegmentedSpec.Companion {
    override fun constructor(): HybridControlSegmented =
      HybridControlSegmented(HostedContent(), MaterialButtonToggleGroup(material))
  }
}

/** Hosts its children as a list row, with a bounded ripple and a press while pressable. */
class HybridControlRow
private constructor(override val nativeState: ViewState) :
  HybridControlRowSpec(), NativeView, ViewOperations by nativeState {
  override var onPress: com.margelo.nitro.core.Callback<() -> Unit>? = null
  override var pressable: Boolean = false
    set(value) {
      field = value
      val view = nativeState.view
      view.isClickable = value
      view.foreground = if (value) ripple(view) else null
      describe()
    }

  override var accessibilityLabel: String = ""
    set(value) { field = value; describe() }
  override var accessibilityState: String = ""
    set(value) { field = value; describe() }
  override var accessibilityDisabled: Boolean = false
    set(value) { field = value; describe() }

  init {
    nativeState.bind(this)
    nativeState.view.setOnClickListener { if (pressable) onPress?.callSync() }
    onSchemeChange(nativeState.view) { pressable = pressable }
    // TalkBack reads a row as one item: its label, then whether it is checked, selected or disabled.
    androidx.core.view.ViewCompat.setAccessibilityDelegate(
      nativeState.view,
      object : androidx.core.view.AccessibilityDelegateCompat() {
        override fun onInitializeAccessibilityNodeInfo(host: View, info: androidx.core.view.accessibility.AccessibilityNodeInfoCompat) {
          super.onInitializeAccessibilityNodeInfo(host, info)
          when (accessibilityState) {
            "checked", "unchecked", "mixed" -> {
              // Read as a checkbox: "Buy milk, checkbox, checked".
              info.className = "android.widget.CheckBox"
              info.isCheckable = true
              info.isChecked = accessibilityState == "checked"
              if (accessibilityState == "mixed") info.stateDescription = "partially checked"
            }
            "selected" -> info.isSelected = true
          }
          if (accessibilityDisabled) info.isEnabled = false
        }
      },
    )
  }

  private fun describe() {
    val view = nativeState.view
    view.contentDescription = accessibilityLabel.ifEmpty { null }
    view.isFocusable = pressable || accessibilityLabel.isNotEmpty() || accessibilityState.isNotEmpty()
    view.importantForAccessibility =
      if (view.isFocusable) View.IMPORTANT_FOR_ACCESSIBILITY_YES else View.IMPORTANT_FOR_ACCESSIBILITY_AUTO
  }

  /** The theme's bounded item ripple, as system list rows use. */
  private fun ripple(view: View): android.graphics.drawable.Drawable? {
    val typed = android.util.TypedValue()
    val context = currentMaterial(view)
    if (!context.theme.resolveAttribute(android.R.attr.selectableItemBackground, typed, true)) return null
    return context.getDrawable(typed.resourceId)
  }

  companion object : HybridControlRowSpec.Companion {
    override fun constructor(): HybridControlRow = HybridControlRow(ViewState(NitroViewGroup(AndroidHost.context)))
  }
}

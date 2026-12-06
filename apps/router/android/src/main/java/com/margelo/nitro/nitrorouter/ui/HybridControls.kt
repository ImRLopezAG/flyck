package com.margelo.nitro.nitrorouter

import android.annotation.SuppressLint
import android.content.Context
import android.content.res.ColorStateList
import android.graphics.Color
import android.text.SpannableString
import android.text.style.ForegroundColorSpan
import android.view.ContextThemeWrapper
import android.view.MotionEvent
import android.view.View
import android.widget.PopupMenu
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
  get() = ContextThemeWrapper(AndroidHost.context, com.google.android.material.R.style.Theme_Material3_DayNight)

/** The context whose configuration says which colour scheme `view` shows now. */
private fun schemeContext(view: View): Context = if (view.isAttachedToWindow) view.rootView.context else AndroidHost.context

/** Whether `view` shows the dark scheme now. */
private fun nightOf(view: View): Int =
  schemeContext(view).resources.configuration.uiMode and android.content.res.Configuration.UI_MODE_NIGHT_MASK

/**
 * Material's theme for the colour scheme `view` shows now. A view's own context keeps the theme it was
 * built with, so after a light/dark switch it would still resolve the old scheme's colours.
 */
internal fun currentMaterial(view: View): Context =
  ContextThemeWrapper(schemeContext(view), com.google.android.material.R.style.Theme_Material3_DayNight)

/**
 * Calls `restyle` when `view` attaches to a window with another colour scheme. A light/dark switch
 * recreates the Activity and moves the existing views into the new one, so their colours must be
 * resolved again.
 */
internal fun onSchemeChange(view: View, restyle: () -> Unit) {
  var night = nightOf(view)
  view.addOnAttachStateChangeListener(object : View.OnAttachStateChangeListener {
    override fun onViewAttachedToWindow(attached: View) {
      val now = nightOf(attached)
      if (now == night) return
      night = now
      restyle()
    }

    override fun onViewDetachedFromWindow(detached: View) = Unit
  })
}

/** A drawable resource by name: the app's own first, then Android's. */
internal fun drawableId(context: Context, name: String): Int {
  val own = context.resources.getIdentifier(name, "drawable", context.packageName)
  return if (own != 0) own else context.resources.getIdentifier(name, "drawable", "android")
}

/** Shows a control's entries in a PopupMenu anchored to `anchor`; picking one reports its index. */
private fun showMenu(anchor: View, actions: Array<ControlMenuAction>, open: () -> Unit, select: (Int) -> Unit) {
  if (actions.isEmpty()) return
  val popup = PopupMenu(material, anchor)
  actions.forEachIndexed { index, action ->
    val title = SpannableString(action.title)
    if (action.destructive == true) title.setSpan(ForegroundColorSpan(Color.RED), 0, title.length, 0)
    val item = popup.menu.add(0, index, index, title)
    item.isEnabled = action.disabled != true
    action.icon?.let { name -> drawableId(anchor.context, name).takeIf { it != 0 }?.let(item::setIcon) }
  }
  if (android.os.Build.VERSION.SDK_INT >= 29) popup.setForceShowIcon(true)
  popup.setOnMenuItemClickListener { item ->
    select(item.itemId)
    true
  }
  open()
  popup.show()
}

/** A MaterialButton; with menu entries it opens them in a PopupMenu instead of calling `onPress`. */
class HybridControlButton
private constructor(private val hosted: HostedContent, private val button: MaterialButton) :
  HybridControlButtonSpec(), NativeView, ViewOperations by hosted.state {
  override val nativeState: ViewState = hosted.state

  init {
    nativeState.bind(this)
    hosted.host(button)
    button.setOnClickListener {
      if (menu.isEmpty()) onPress?.callSync()
      else showMenu(button, menu, { onMenuOpen?.callSync() }) { onMenuSelect?.callSync(it.toDouble()) }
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
        CircularProgressIndicatorSpec(button.context, null).apply { indicatorSize = (18 * density).toInt() },
      )
      else -> icon?.let { drawableId(button.context, it) }?.takeIf { it != 0 }?.let { button.context.getDrawable(it) }
    }
    button.iconPadding = if (iconOnly) 0 else (8 * density).toInt()
    button.textSize = when (size) {
      "small" -> 12f
      "large" -> 16f
      else -> 14f
    }
    applyVariant(button, variant, role, themeTint(tintColor))
    hosted.invalidate()
  }

  private val density get() = button.resources.displayMetrics.density

  companion object : HybridControlButtonSpec.Companion {
    override fun constructor(): HybridControlButton = HybridControlButton(HostedContent(), MaterialButton(material))
  }
}

/** The theme's tint from its 0xRRGGBBAA number as ARGB, or null for Material's own primary. */
internal fun themeTint(rgba: Double): Int? = if (rgba < 0) null else ViewState.colorToArgb(rgba)

/** Material's look for each variant, set on the one button so its listeners survive the change. */
private fun applyVariant(button: MaterialButton, variant: String, role: String, tint: Int?) {
  val typed = android.util.TypedValue()
  val theme = currentMaterial(button).theme
  fun color(id: Int) = if (theme.resolveAttribute(id, typed, true)) typed.data else Color.BLACK
  val primary = tint ?: color(androidx.appcompat.R.attr.colorPrimary)
  val onPrimary = color(com.google.android.material.R.attr.colorOnPrimary)
  val accent = if (role == "destructive") color(androidx.appcompat.R.attr.colorError) else primary
  when (variant) {
    "text", "bar" -> {
      button.backgroundTintList = ColorStateList.valueOf(Color.TRANSPARENT)
      button.setTextColor(accent)
      button.iconTint = ColorStateList.valueOf(accent)
      button.strokeWidth = 0
    }
    "outlined" -> {
      button.backgroundTintList = ColorStateList.valueOf(Color.TRANSPARENT)
      button.setTextColor(accent)
      button.iconTint = ColorStateList.valueOf(accent)
      button.strokeWidth = button.resources.displayMetrics.density.toInt()
      button.strokeColor = ColorStateList.valueOf(color(com.google.android.material.R.attr.colorOutline))
    }
    "tonal" -> {
      button.backgroundTintList = ColorStateList.valueOf(color(com.google.android.material.R.attr.colorSecondaryContainer))
      button.setTextColor(color(com.google.android.material.R.attr.colorOnSecondaryContainer))
      button.iconTint = ColorStateList.valueOf(color(com.google.android.material.R.attr.colorOnSecondaryContainer))
      button.strokeWidth = 0
    }
    else -> {
      button.backgroundTintList = ColorStateList.valueOf(accent)
      button.setTextColor(onPrimary)
      button.iconTint = ColorStateList.valueOf(onPrimary)
      button.strokeWidth = 0
    }
  }
}

/** Reports touch-down without consuming it, so the click and any scrolling parent still get the touch. */
@SuppressLint("ClickableViewAccessibility")
private fun pressIn(view: View, onDown: () -> Unit) {
  view.setOnTouchListener { _, event ->
    if (event.actionMasked == MotionEvent.ACTION_DOWN && view.isEnabled) onDown()
    false
  }
}

/** Hosts its children and opens a PopupMenu on long press over them. */
class HybridControlContextMenu
private constructor(override val nativeState: ViewState) :
  HybridControlContextMenuSpec(), NativeView, ViewOperations by nativeState {
  override var menu: Array<ControlMenuAction> = emptyArray()
  override var onMenuOpen: com.margelo.nitro.core.Callback<() -> Unit>? = null
  override var onMenuSelect: com.margelo.nitro.core.Callback<(index: Double) -> Unit>? = null

  init {
    nativeState.bind(this)
    nativeState.view.setOnLongClickListener { view ->
      if (menu.isEmpty()) return@setOnLongClickListener false
      showMenu(view, menu, { onMenuOpen?.callSync() }) { onMenuSelect?.callSync(it.toDouble()) }
      true
    }
  }

  companion object : HybridControlContextMenuSpec.Companion {
    override fun constructor(): HybridControlContextMenu =
      HybridControlContextMenu(ViewState(NitroViewGroup(AndroidHost.context)))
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
      if (checked && !applying) onChange?.callSync(group.indexOfChild(group.findViewById(id)).toDouble())
    }
    hosted.host(group)
    onSchemeChange(group) {
      // Outlined segments take their colours when they are built, so build them again.
      rebuild = true
      needsUpdate = true
      applyProps()
    }
  }

  private var rebuild = false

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
        group.addView(button)
      }
      hosted.invalidate()
    }
    val index = selectedIndex.toInt()
    if (index in segments.indices && index < group.childCount) group.check(group.getChildAt(index).id) else group.clearChecked()
    for (child in 0 until group.childCount) group.getChildAt(child).isEnabled = !disabled
    themeTint(tintColor)?.let { tint ->
      // Checked segments fill with the tint; the others keep Material's outlined look.
      val checked = intArrayOf(android.R.attr.state_checked)
      for (child in 0 until group.childCount) {
        val button = group.getChildAt(child) as MaterialButton
        button.backgroundTintList = ColorStateList(arrayOf(checked, intArrayOf()), intArrayOf(tint, Color.TRANSPARENT))
        button.setTextColor(ColorStateList(arrayOf(checked, intArrayOf()), intArrayOf(Color.WHITE, tint)))
      }
    }
    applying = false
  }

  companion object : HybridControlSegmentedSpec.Companion {
    override fun constructor(): HybridControlSegmented =
      HybridControlSegmented(HostedContent(), MaterialButtonToggleGroup(material))
  }
}

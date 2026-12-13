package com.margelo.nitro.flyck_ui

import com.margelo.nitro.flyck.*

import android.content.Context
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.RectF
import android.graphics.Typeface
import android.os.Handler
import android.os.Looper
import android.util.TypedValue
import android.view.ContextThemeWrapper
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.ViewConfiguration
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.PopupMenu
import android.widget.TextView
import androidx.appcompat.content.res.AppCompatResources
import androidx.appcompat.widget.TooltipCompat
import androidx.recyclerview.widget.RecyclerView
import com.google.android.material.button.MaterialButton
import com.google.android.material.button.MaterialSplitButton
import com.google.android.material.card.MaterialCardView
import com.google.android.material.carousel.CarouselLayoutManager
import com.google.android.material.carousel.CarouselSnapHelper
import com.google.android.material.carousel.HeroCarouselStrategy
import com.google.android.material.carousel.MaskableFrameLayout
import com.google.android.material.carousel.MultiBrowseCarouselStrategy
import com.google.android.material.carousel.UncontainedCarouselStrategy
import com.google.android.material.checkbox.MaterialCheckBox
import com.google.android.material.chip.Chip
import com.google.android.material.chip.ChipDrawable
import com.google.android.material.color.MaterialColors
import com.google.android.material.floatingactionbutton.ExtendedFloatingActionButton
import com.google.android.material.floatingactionbutton.FloatingActionButton
import com.google.android.material.radiobutton.MaterialRadioButton
import com.google.android.material.shape.MaterialShapeDrawable
import com.google.android.material.shape.RelativeCornerSize
import com.google.android.material.shape.ShapeAppearanceModel
import com.google.android.material.snackbar.BaseTransientBottomBar
import com.google.android.material.snackbar.Snackbar
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callSync
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.NitroViewGroup
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState
import kotlin.math.abs
import kotlin.math.roundToInt
import com.google.android.material.R as M

private val m3: Context
  get() = controlContext()

private val m3Activity: Context
  get() = dialogContext()

private fun Context.px(dp: Double) = (dp * resources.displayMetrics.density).toFloat()

private fun Context.role(attr: Int) = MaterialColors.getColor(this, attr, Color.BLACK)

/** An Android colour as the 0xRRGGBBAA JavaScript passes, so a getter reports what is drawn. */
private fun rgbaOf(argb: Int): Double = (((argb.toLong() and 0xffffffL) shl 8) or ((argb.toLong() ushr 24) and 0xffL)).toDouble()

private fun drawableNamed(context: Context, name: String) =
  if (name.isEmpty()) null else drawableId(context, name).takeIf { it != 0 }?.let { AppCompatResources.getDrawable(context, it) }

private fun checkedList(checked: Int, other: Int) =
  ColorStateList(arrayOf(intArrayOf(android.R.attr.state_checked), intArrayOf()), intArrayOf(checked, other))

/**
 * A check control's glyph colours in the scheme `context` shows: `checked` (the primary by default)
 * when checked, the on-surface-variant role otherwise, and Material's 38% on-surface when disabled.
 */
private fun glyphList(context: Context, checked: Int?): ColorStateList {
  val disabled = (themeColor(context, M.attr.colorOnSurface) and 0x00FFFFFF) or (0x61 shl 24)
  return ColorStateList(
    arrayOf(intArrayOf(-android.R.attr.state_enabled), intArrayOf(android.R.attr.state_checked), intArrayOf()),
    intArrayOf(disabled, checked ?: themeColor(context, androidx.appcompat.R.attr.colorPrimary), themeColor(context, M.attr.colorOnSurfaceVariant)),
  )
}

/** A check control's label colour in the scheme `context` shows, faded when disabled. */
private fun labelList(context: Context): ColorStateList {
  val onSurface = themeColor(context, M.attr.colorOnSurface)
  return ColorStateList(
    arrayOf(intArrayOf(-android.R.attr.state_enabled), intArrayOf()),
    intArrayOf((onSurface and 0x00FFFFFF) or (0x61 shl 24), onSurface),
  )
}

/** A Material 3 badge: an error-coloured dot, or a pill around short text. */
class HybridAndroidBadge
private constructor(private val hosted: HostedContent, private val label: TextView) :
  HybridAndroidBadgeSpec(), NativeView, ViewOperations by hosted.state {
  override val nativeState: ViewState = hosted.state
  private var needsUpdate = true

  init {
    nativeState.bind(this)
    label.gravity = Gravity.CENTER
    label.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11f)
    label.typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
    label.includeFontPadding = false
    hosted.host(label)
    // Its roles are resolved when it updates, so a light/dark switch updates it again.
    onSchemeChange(label) { needsUpdate = true; restyle() }
  }

  override var text: String = ""
    set(next) { field = next; needsUpdate = true }
  override var containerColor: Double = -1.0
    set(next) { field = next; needsUpdate = true }
  override var contentColor: Double = -1.0
    set(next) { field = next; needsUpdate = true }

  override fun afterUpdate() {
    nativeState.afterUpdate()
    restyle()
  }

  private fun restyle() {
    if (!needsUpdate) return
    needsUpdate = false
    val context = label.context
    val material = m3
    val pill = MaterialShapeDrawable(ShapeAppearanceModel.builder().setAllCornerSizes(RelativeCornerSize(0.5f)).build())
    pill.fillColor = ColorStateList.valueOf(themeTint(containerColor) ?: themeColor(m3, androidx.appcompat.R.attr.colorError))
    label.background = pill
    label.setTextColor(themeTint(contentColor) ?: themeColor(m3, M.attr.colorOnError))
    label.text = text
    val small = context.px(if (text.isEmpty()) 6.0 else 16.0).roundToInt()
    label.minWidth = small
    label.minHeight = small
    val padding = if (text.isEmpty()) 0 else context.px(4.0).roundToInt()
    label.setPadding(padding, 0, padding, 0)
    hosted.invalidate()
  }

  companion object : HybridAndroidBadgeSpec.Companion {
    override fun constructor(): HybridAndroidBadge = HybridAndroidBadge(HostedContent(), TextView(AndroidHost.context))
  }
}

/**
 * A MaterialCardView whose children are Nitro views: it draws the card (shape, stroke, elevation,
 * ripple) and places each child where Yoga put it instead of laying them out as a FrameLayout.
 */
private class YogaCardView(context: Context) : MaterialCardView(context) {
  override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
    val state = tag as ViewState
    val density = resources.displayMetrics.density
    fun size(spec: Int, desired: Double) =
      if (MeasureSpec.getMode(spec) == MeasureSpec.UNSPECIFIED) (desired * density).roundToInt() else MeasureSpec.getSize(spec)
    setMeasuredDimension(size(widthMeasureSpec, state.layoutFrame.width), size(heightMeasureSpec, state.layoutFrame.height))
    for (index in 0 until childCount) {
      val child = getChildAt(index)
      val frame = (child.tag as? ViewState)?.layoutFrame ?: continue
      child.measure(
        MeasureSpec.makeMeasureSpec((frame.width * density).roundToInt().coerceAtLeast(0), MeasureSpec.EXACTLY),
        MeasureSpec.makeMeasureSpec((frame.height * density).roundToInt().coerceAtLeast(0), MeasureSpec.EXACTLY),
      )
    }
  }

  override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) {
    val density = resources.displayMetrics.density
    for (index in 0 until childCount) {
      val child = getChildAt(index)
      val frame = (child.tag as? ViewState)?.layoutFrame ?: continue
      val x = (frame.x * density).roundToInt()
      val y = (frame.y * density).roundToInt()
      child.layout(x, y, x + child.measuredWidth, y + child.measuredHeight)
    }
  }
}

/** The Material shape drawable a card draws its container with, inside any wrapping drawables. */
private fun elevationDrawable(drawable: android.graphics.drawable.Drawable?): com.google.android.material.shape.MaterialShapeDrawable? =
  when (drawable) {
    is com.google.android.material.shape.MaterialShapeDrawable -> drawable
    is android.graphics.drawable.InsetDrawable -> elevationDrawable(drawable.drawable)
    is android.graphics.drawable.RippleDrawable -> elevationDrawable(drawable.getDrawable(0))
    is android.graphics.drawable.LayerDrawable -> (0 until drawable.numberOfLayers).firstNotNullOfOrNull { elevationDrawable(drawable.getDrawable(it)) }
    else -> null
  }

private data class CardLook(val role: Int, val radius: Double, val elevation: Double, val stroke: Double)

/** Card and Surface: a MaterialCardView in one of Material 3's card looks, with Yoga children. */
class HybridAndroidCard
private constructor(override val nativeState: ViewState, private val card: YogaCardView) :
  HybridAndroidCardSpec(), NativeView, ViewOperations by nativeState {
  private var needsUpdate = true

  init {
    // Binding gives the view Nitro's own background; the card keeps Material's, which draws its
    // shape, stroke and shadow.
    val material = card.background
    nativeState.bind(this)
    card.background = material
    card.setOnClickListener { onPress?.callSync() }
    card.isClickable = false
    onSchemeChange(card) { needsUpdate = true; restyle() }
  }

  override var variant: String = "elevated"
    set(next) { field = next; needsUpdate = true }
  private var requestedContainer = -1.0
  /** The colour the card is drawn with. */
  override var containerColor: Double
    get() = rgbaOf(card.cardBackgroundColor.defaultColor)
    set(next) { requestedContainer = next; needsUpdate = true }
  override var strokeColor: Double = -1.0
    set(next) { field = next; needsUpdate = true }
  private var requestedRadius = -1.0
  /** The radius the card is drawn with, in dp. */
  override var shapeRadius: Double
    get() = (card.radius / card.resources.displayMetrics.density).toDouble()
    set(next) { requestedRadius = next; needsUpdate = true }
  override var shadowElevation: Double = -1.0
    set(next) { field = next; needsUpdate = true }
  override var pressable: Boolean = false
    set(next) { field = next; card.isClickable = next; card.isFocusable = next }
  override var onPress: Callback<() -> Unit>? = null

  override fun afterUpdate() {
    nativeState.afterUpdate()
    restyle()
  }

  private fun restyle() {
    if (!needsUpdate) return
    needsUpdate = false
    val context = card.context
    // Material 3's card specs: elevated, filled and outlined cards, and a plain surface.
    val look = when (variant) {
      "filled" -> CardLook(M.attr.colorSurfaceContainerHighest, 12.0, 0.0, 0.0)
      "outlined" -> CardLook(M.attr.colorSurface, 12.0, 0.0, 1.0)
      "surface" -> CardLook(M.attr.colorSurface, 0.0, 0.0, 0.0)
      else -> CardLook(M.attr.colorSurfaceContainerLow, 12.0, 1.0, 0.0)
    }
    val material = m3
    // Material tints an elevated surface from the theme the card was built in; after a light/dark
    // switch that is the old scheme, whose surface no longer matches, so the container lost its tint.
    elevationDrawable(card.background)?.initializeElevationOverlay(currentMaterial(card))
    card.setCardBackgroundColor(themeTint(requestedContainer) ?: themeColor(m3, look.role))
    card.radius = context.px(if (requestedRadius >= 0) requestedRadius else look.radius)
    card.cardElevation = context.px(if (shadowElevation >= 0) shadowElevation else look.elevation)
    val strokeTint = themeTint(strokeColor)
    // A stroke colour on a card without one gives it Material's 1dp outline.
    card.strokeWidth = context.px(if (strokeTint != null && look.stroke == 0.0) 1.0 else look.stroke).roundToInt()
    card.strokeColor = strokeTint ?: themeColor(m3, M.attr.colorOutlineVariant)
  }

  companion object : HybridAndroidCardSpec.Companion {
    override fun constructor(): HybridAndroidCard = YogaCardView(m3).let { HybridAndroidCard(ViewState(it), it) }
  }
}

/** A Material Chip in one of Material 3's four chip styles. */
class HybridAndroidChip
private constructor(private val hosted: HostedContent, private val chip: Chip) :
  HybridAndroidChipSpec(), NativeView, ViewOperations by hosted.state {
  override val nativeState: ViewState = hosted.state
  private var needsUpdate = true
  private var appliedStyle = ""

  init {
    nativeState.bind(this)
    chip.setOnClickListener {
      // Controlled: a filter chip shows what JavaScript says, so its own toggle goes back.
      chip.isChecked = selected
      onPress?.callSync()
    }
    chip.setOnCloseIconClickListener { onClose?.callSync() }
    hosted.host(chip)
    // The chip's drawable keeps the label and icon colours of the scheme it was built in, so a
    // light/dark switch builds it again from the scheme shown now.
    onSchemeChange(chip) { appliedStyle = ""; needsUpdate = true; restyle() }
  }

  override var text: String = ""
    set(next) { field = next; needsUpdate = true }
  override var icon: String = ""
    set(next) { field = next; needsUpdate = true }
  override var chipStyle: String = "assist"
    set(next) { field = next; needsUpdate = true }
  override var selected: Boolean = false
    set(next) { field = next; needsUpdate = true }
  override var closable: Boolean = false
    set(next) { field = next; needsUpdate = true }
  override var disabled: Boolean = false
    set(next) { field = next; chip.isEnabled = !next }
  private var requestedContainer = -1.0
  /** The chip's unselected colour as drawn. */
  override var containerColor: Double
    get() = rgbaOf(chip.chipBackgroundColor?.defaultColor ?: Color.TRANSPARENT)
    set(next) { requestedContainer = next; needsUpdate = true }
  override var tintColor: Double = -1.0
    set(next) { field = next; needsUpdate = true }
  private var requestedRadius = -1.0
  /** The chip's corner radius as drawn, in dp. */
  override var shapeRadius: Double
    get() {
      val bounds = RectF(0f, 0f, chip.width.toFloat(), chip.chipMinHeight)
      return (chip.shapeAppearanceModel.topLeftCornerSize.getCornerSize(bounds) / chip.resources.displayMetrics.density).toDouble()
    }
    set(next) { requestedRadius = next; needsUpdate = true }
  override var onPress: Callback<() -> Unit>? = null
  override var onClose: Callback<() -> Unit>? = null

  override fun afterUpdate() {
    nativeState.afterUpdate()
    restyle()
  }

  private fun restyle() {
    if (!needsUpdate) return
    needsUpdate = false
    val context = m3
    if (chipStyle != appliedStyle) {
      appliedStyle = chipStyle
      val style = when (chipStyle) {
        "filter" -> M.style.Widget_Material3_Chip_Filter
        "input" -> M.style.Widget_Material3_Chip_Input
        "suggestion" -> M.style.Widget_Material3_Chip_Suggestion
        else -> M.style.Widget_Material3_Chip_Assist
      }
      chip.setChipDrawable(ChipDrawable.createFromAttributes(context, null, 0, style))
      // The label is the chip's own text, which keeps the colour it had unless set again from the style.
      val styled = context.obtainStyledAttributes(null, intArrayOf(android.R.attr.textColor), 0, style)
      styled.getColorStateList(0)?.let(chip::setTextColor)
      styled.recycle()
    }
    chip.text = text
    val drawable = drawableNamed(context, icon)
    chip.chipIcon = drawable
    chip.isChipIconVisible = drawable != null
    chip.isCheckable = chipStyle == "filter"
    chip.isChecked = chipStyle == "filter" && selected
    chip.isCloseIconVisible = closable || chipStyle == "input"
    val base = chip.chipBackgroundColor?.defaultColor ?: Color.TRANSPARENT
    val container = themeTint(requestedContainer) ?: base
    val selectedColor = themeTint(tintColor) ?: themeColor(m3, M.attr.colorSecondaryContainer)
    chip.chipBackgroundColor = checkedList(selectedColor, container)
    if (requestedRadius >= 0) chip.shapeAppearanceModel = chip.shapeAppearanceModel.withCornerSize(context.px(requestedRadius))
    hosted.invalidate()
  }

  companion object : HybridAndroidChipSpec.Companion {
    override fun constructor(): HybridAndroidChip = HybridAndroidChip(HostedContent(), Chip(m3))
  }
}

/** A MaterialCheckBox with its label, controlled by JavaScript. */
class HybridAndroidCheckbox
private constructor(private val hosted: HostedContent, private val box: MaterialCheckBox) :
  HybridAndroidCheckboxSpec(), NativeView, ViewOperations by hosted.state {
  override val nativeState: ViewState = hosted.state
  private var applying = false

  init {
    nativeState.bind(this)
    box.setOnCheckedChangeListener { _, next ->
      if (applying) return@setOnCheckedChangeListener
      applying = true
      box.isChecked = checked
      applying = false
      onChange?.callSync(next)
    }
    hosted.host(box)
    // The label and glyph keep the colours of the scheme the box was built in.
    onSchemeChange(box) { restyle() }
  }

  private fun restyle() {
    val context = m3
    box.setTextColor(labelList(context))
    box.buttonTintList = glyphList(context, themeTint(tintColor))
  }

  override var checked: Boolean = false
    set(next) { field = next; applying = true; box.isChecked = next; applying = false }
  override var label: String = ""
    set(next) { field = next; box.text = next; hosted.invalidate() }
  override var disabled: Boolean = false
    set(next) { field = next; box.isEnabled = !next }
  override var tintColor: Double = -1.0
    set(next) {
      field = next
      restyle()
    }
  override var onChange: Callback<(checked: Boolean) -> Unit>? = null
  private var styled = false

  override fun afterUpdate() {
    nativeState.afterUpdate()
    // One look from the first commit, so a box built in a scheme matches one switched into it.
    if (!styled) { styled = true; restyle() }
  }

  companion object : HybridAndroidCheckboxSpec.Companion {
    override fun constructor(): HybridAndroidCheckbox = HybridAndroidCheckbox(HostedContent(), MaterialCheckBox(m3))
  }
}

/** A MaterialRadioButton with its label; a tap reports itself and JavaScript selects it. */
class HybridAndroidRadioButton
private constructor(private val hosted: HostedContent, private val radio: MaterialRadioButton) :
  HybridAndroidRadioButtonSpec(), NativeView, ViewOperations by hosted.state {
  override val nativeState: ViewState = hosted.state

  init {
    nativeState.bind(this)
    radio.setOnClickListener {
      radio.isChecked = selected
      onPress?.callSync()
    }
    hosted.host(radio)
    // The label and glyph keep the colours of the scheme the button was built in.
    onSchemeChange(radio) { restyle() }
  }

  private fun restyle() {
    val context = m3
    radio.setTextColor(labelList(context))
    radio.buttonTintList = glyphList(context, themeTint(tintColor))
  }

  override var selected: Boolean = false
    set(next) { field = next; radio.isChecked = next }
  override var label: String = ""
    set(next) { field = next; radio.text = next; hosted.invalidate() }
  override var disabled: Boolean = false
    set(next) { field = next; radio.isEnabled = !next }
  override var tintColor: Double = -1.0
    set(next) {
      field = next
      restyle()
    }
  override var onPress: Callback<() -> Unit>? = null
  private var styled = false

  override fun afterUpdate() {
    nativeState.afterUpdate()
    // One look from the first commit, so a button built in a scheme matches one switched into it.
    if (!styled) { styled = true; restyle() }
  }

  companion object : HybridAndroidRadioButtonSpec.Companion {
    override fun constructor(): HybridAndroidRadioButton = HybridAndroidRadioButton(HostedContent(), MaterialRadioButton(m3))
  }
}

/** A FloatingActionButton, or an ExtendedFloatingActionButton when it has text. */
class HybridAndroidFab private constructor(private val hosted: HostedContent) :
  HybridAndroidFabSpec(), NativeView, ViewOperations by hosted.state {
  override val nativeState: ViewState = hosted.state
  private var needsUpdate = true
  private var button: View? = null

  init {
    nativeState.bind(this)
    onSchemeChange(hosted.container) {
      needsUpdate = true
      afterUpdate()
    }
  }

  override var icon: String = ""
    set(next) { field = next; needsUpdate = true }
  override var text: String = ""
    set(next) { field = next; needsUpdate = true }
  override var label: String = ""
    set(next) { field = next; needsUpdate = true }
  override var size: String = "normal"
    set(next) { field = next; needsUpdate = true }
  override var containerColor: Double = -1.0
    set(next) { field = next; needsUpdate = true }
  override var contentColor: Double = -1.0
    set(next) { field = next; needsUpdate = true }
  override var onPress: Callback<() -> Unit>? = null

  override fun afterUpdate() {
    nativeState.afterUpdate()
    if (!needsUpdate) return
    needsUpdate = false
    val context = m3
    val drawable = drawableNamed(context, icon)
    // Material's primary container and its content colour from the app's seeded palette, set
    // explicitly so a FAB looks the same whichever screen or context built it.
    val container = ColorStateList.valueOf(themeTint(containerColor) ?: themeColor(context, M.attr.colorPrimaryContainer))
    val content = ColorStateList.valueOf(themeTint(contentColor) ?: themeColor(context, M.attr.colorOnPrimaryContainer))
    val next: View = if (text.isNotEmpty()) {
      val extended = button as? ExtendedFloatingActionButton ?: ExtendedFloatingActionButton(context)
      extended.text = text
      extended.icon = drawable
      extended.backgroundTintList = container
      extended.setTextColor(content)
      extended.iconTint = content
      extended
    } else {
      val fab = button as? FloatingActionButton ?: FloatingActionButton(context)
      fab.setImageDrawable(drawable)
      when (size) {
        "small" -> { fab.customSize = FloatingActionButton.NO_CUSTOM_SIZE; fab.size = FloatingActionButton.SIZE_MINI }
        "large" -> { fab.customSize = context.px(96.0).roundToInt(); fab.setMaxImageSize(context.px(36.0).roundToInt()) }
        else -> { fab.customSize = FloatingActionButton.NO_CUSTOM_SIZE; fab.size = FloatingActionButton.SIZE_NORMAL }
      }
      fab.backgroundTintList = container
      fab.imageTintList = content
      fab
    }
    // The icon is a resource name, never something to read out.
    next.contentDescription = label.ifEmpty { text }.ifEmpty { null }
    if (next !== button) {
      next.setOnClickListener { onPress?.callSync() }
      button = next
      // The container keeps the button's shadow, which falls outside its frame.
      val wrapper = FrameLayout(context)
      wrapper.clipChildren = false
      wrapper.clipToPadding = false
      val padding = context.px(6.0).roundToInt()
      wrapper.setPadding(padding, padding, padding, padding)
      wrapper.addView(next, FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER))
      hosted.host(wrapper)
    }
    hosted.invalidate()
  }

  companion object : HybridAndroidFabSpec.Companion {
    override fun constructor(): HybridAndroidFab = HybridAndroidFab(HostedContent())
  }
}

/** A Yoga container that shows its tooltip on a long press anywhere over its children. */
private class TooltipViewGroup(context: Context) : NitroViewGroup(context) {
  private val strandedLayout = StrandedLayout(this)

  override fun requestLayout() {
    super.requestLayout()
    // The constructor runs before this property is set.
    @Suppress("SENSELESS_COMPARISON")
    if (strandedLayout != null) strandedLayout.requested()
  }

  private val handler = Handler(Looper.getMainLooper())
  private val slop = ViewConfiguration.get(context).scaledTouchSlop
  private var downX = 0f
  private var downY = 0f
  private val longPress = Runnable { performLongClick(downX, downY) }

  override fun dispatchTouchEvent(event: MotionEvent): Boolean {
    when (event.actionMasked) {
      MotionEvent.ACTION_DOWN -> {
        downX = event.x
        downY = event.y
        handler.postDelayed(longPress, ViewConfiguration.getLongPressTimeout().toLong())
      }
      MotionEvent.ACTION_MOVE -> if (abs(event.x - downX) > slop || abs(event.y - downY) > slop) handler.removeCallbacks(longPress)
      MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> handler.removeCallbacks(longPress)
    }
    return super.dispatchTouchEvent(event)
  }
}

/** Sets the platform tooltip on a container of Nitro views. */
class HybridAndroidTooltip
private constructor(override val nativeState: ViewState, private val group: TooltipViewGroup) :
  HybridAndroidTooltipSpec(), NativeView, ViewOperations by nativeState {
  init {
    nativeState.bind(this)
  }

  override var text: String = ""
    set(next) { field = next; TooltipCompat.setTooltipText(group, next.ifEmpty { null }) }

  companion object : HybridAndroidTooltipSpec.Companion {
    override fun constructor(): HybridAndroidTooltip = TooltipViewGroup(AndroidHost.context).let { HybridAndroidTooltip(ViewState(it), it) }
  }
}

/** A checkable MaterialButton: tonal when off, primary when on. */
class HybridAndroidToggleButton
private constructor(private val hosted: HostedContent, private val button: MaterialButton) :
  HybridAndroidToggleButtonSpec(), NativeView, ViewOperations by hosted.state {
  override val nativeState: ViewState = hosted.state
  private var applying = false
  private var needsUpdate = true

  init {
    nativeState.bind(this)
    button.isCheckable = true
    button.addOnCheckedChangeListener { _, next ->
      if (applying) return@addOnCheckedChangeListener
      applying = true
      button.isChecked = checked
      applying = false
      onChange?.callSync(next)
    }
    hosted.host(button)
    onSchemeChange(button) { needsUpdate = true; restyle() }
  }

  override var title: String = ""
    set(next) { field = next; needsUpdate = true }
  override var icon: String = ""
    set(next) { field = next; needsUpdate = true }
  override var checked: Boolean = false
    set(next) { field = next; applying = true; button.isChecked = next; applying = false }
  override var disabled: Boolean = false
    set(next) { field = next; button.isEnabled = !next }
  override var tintColor: Double = -1.0
    set(next) { field = next; needsUpdate = true }
  override var onChange: Callback<(checked: Boolean) -> Unit>? = null

  override fun afterUpdate() {
    nativeState.afterUpdate()
    restyle()
  }

  private fun restyle() {
    if (!needsUpdate) return
    needsUpdate = false
    val context = button.context
    button.text = title
    button.icon = drawableNamed(context, icon)
    val material = m3
    val primary = themeTint(tintColor) ?: themeColor(m3, androidx.appcompat.R.attr.colorPrimary)
    button.backgroundTintList = checkedList(primary, themeColor(m3, M.attr.colorSurfaceContainer))
    val content = checkedList(themeColor(m3, M.attr.colorOnPrimary), themeColor(m3, M.attr.colorOnSurfaceVariant))
    button.setTextColor(content)
    button.iconTint = content
    hosted.invalidate()
  }

  companion object : HybridAndroidToggleButtonSpec.Companion {
    override fun constructor(): HybridAndroidToggleButton = HybridAndroidToggleButton(HostedContent(), MaterialButton(m3))
  }
}

/** A MaterialSplitButton: the leading button calls onPress, the trailing chevron opens the menu. */
class HybridAndroidSplitButton private constructor(private val hosted: HostedContent) :
  HybridAndroidSplitButtonSpec(), NativeView, ViewOperations by hosted.state {
  override val nativeState: ViewState = hosted.state
  private val split = MaterialSplitButton(m3)
  private val leading = MaterialButton(m3, null, M.attr.materialSplitButtonLeadingFilledStyle)
  private val trailing = MaterialButton(m3, null, M.attr.materialSplitButtonIconFilledStyle)
  private var needsUpdate = true

  init {
    nativeState.bind(this)
    leading.id = View.generateViewId()
    trailing.id = View.generateViewId()
    trailing.isCheckable = true
    trailing.icon = AppCompatResources.getDrawable(m3, M.drawable.m3_split_button_chevron_avd)
    trailing.contentDescription = "More options"
    leading.setOnClickListener { onPress?.callSync() }
    trailing.setOnClickListener { openMenu() }
    split.addView(leading, ViewGroup.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT))
    // Measured unconstrained, the group gives the chevron button no width of its own.
    split.addView(trailing, ViewGroup.LayoutParams(m3.px(48.0).roundToInt(), ViewGroup.LayoutParams.WRAP_CONTENT))
    // A button group: measured again after each layout it would never settle (see HostedContent.host).
    hosted.host(split, remeasureAfterLayout = false)
    onSchemeChange(split) { needsUpdate = true; restyle() }
  }

  private fun openMenu() {
    if (menu.isEmpty()) {
      trailing.isChecked = false
      return
    }
    val popup = PopupMenu(m3, trailing)
    menu.forEachIndexed { index, title -> popup.menu.add(0, index, index, title) }
    popup.setOnMenuItemClickListener { item ->
      onMenuSelect?.callSync(item.itemId.toDouble())
      true
    }
    popup.setOnDismissListener { trailing.isChecked = false }
    popup.show()
  }

  override var title: String = ""
    set(next) { field = next; needsUpdate = true }
  override var icon: String = ""
    set(next) { field = next; needsUpdate = true }
  override var menu: Array<String> = arrayOf()
  override var disabled: Boolean = false
    set(next) { field = next; leading.isEnabled = !next; trailing.isEnabled = !next }
  override var tintColor: Double = -1.0
    set(next) { field = next; needsUpdate = true }
  override var onPress: Callback<() -> Unit>? = null
  override var onMenuSelect: Callback<(index: Double) -> Unit>? = null

  override fun afterUpdate() {
    nativeState.afterUpdate()
    restyle()
  }

  private fun restyle() {
    if (!needsUpdate) return
    needsUpdate = false
    leading.text = title
    leading.icon = drawableNamed(leading.context, icon)
    // Filled split buttons: the primary container with on-primary content, resolved in the scheme
    // shown now, since the buttons keep the colours of the scheme they were built in.
    val primary = themeColor(m3, androidx.appcompat.R.attr.colorPrimary)
    val fill = themeTint(tintColor) ?: primary
    val container = ColorStateList.valueOf(fill)
    // On-primary over the scheme's primary; over any other fill, such as a theme primary that is one
    // colour in both schemes, the dark scheme's on-primary would be dark on a mid-tone fill, so the
    // label takes white or black by the fill's lightness.
    val onFill = when {
      fill == primary -> themeColor(m3, M.attr.colorOnPrimary)
      com.google.android.material.color.MaterialColors.isColorLight(fill) -> android.graphics.Color.BLACK
      else -> android.graphics.Color.WHITE
    }
    val content = ColorStateList.valueOf(onFill)
    for (button in listOf(leading, trailing)) {
      button.backgroundTintList = container
      button.setTextColor(content)
      button.iconTint = content
    }
    hosted.invalidate()
  }

  companion object : HybridAndroidSplitButtonSpec.Companion {
    override fun constructor(): HybridAndroidSplitButton = HybridAndroidSplitButton(HostedContent())
  }
}

private class CarouselHolder(val frame: MaskableFrameLayout, val icon: ImageView, val title: TextView) : RecyclerView.ViewHolder(frame)

/** The carousel's items: masked frames with a colour, a centred icon and a title. */
private class CarouselAdapter(private val owner: HybridAndroidCarousel) : RecyclerView.Adapter<CarouselHolder>() {
  override fun getItemCount() = owner.items.size

  override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): CarouselHolder {
    val context = parent.context
    val frame = MaskableFrameLayout(context)
    val icon = ImageView(context)
    val title = TextView(context)
    title.setTextColor(Color.WHITE)
    title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16f)
    title.typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
    val padding = context.px(16.0).roundToInt()
    title.setPadding(padding, padding, padding, padding)
    val iconSize = context.px(48.0).roundToInt()
    frame.addView(icon, FrameLayout.LayoutParams(iconSize, iconSize, Gravity.CENTER))
    frame.addView(title, FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM or Gravity.START))
    val holder = CarouselHolder(frame, icon, title)
    frame.setOnClickListener {
      val position = holder.bindingAdapterPosition
      if (position != RecyclerView.NO_POSITION) owner.onItemPress?.callSync(position.toDouble())
    }
    return holder
  }

  override fun onBindViewHolder(holder: CarouselHolder, position: Int) {
    val item = owner.items[position]
    val context = holder.frame.context
    holder.frame.layoutParams = RecyclerView.LayoutParams(context.px(owner.itemWidth).roundToInt(), ViewGroup.LayoutParams.MATCH_PARENT)
    holder.frame.setBackgroundColor(themeTint(item.color) ?: m3.role(M.attr.colorPrimaryContainer))
    if (owner.shapeRadius >= 0) {
      holder.frame.shapeAppearanceModel = ShapeAppearanceModel.builder().setAllCornerSizes(context.px(owner.shapeRadius)).build()
    }
    val drawable = drawableNamed(context, item.icon)
    holder.icon.setImageDrawable(drawable)
    holder.icon.imageTintList = ColorStateList.valueOf(Color.WHITE)
    holder.title.text = item.title
    holder.frame.contentDescription = item.title
  }
}

/** A RecyclerView laid out by Material's CarouselLayoutManager and snapped by its snap helper. */
class HybridAndroidCarousel private constructor(private val hosted: HostedContent) :
  HybridAndroidCarouselSpec(), NativeView, ViewOperations by hosted.state {
  override val nativeState: ViewState = hosted.state
  private val recycler = RecyclerView(m3)
  private val adapter = CarouselAdapter(this)
  private var appliedStrategy = ""
  private var needsUpdate = true

  init {
    nativeState.bind(this)
    recycler.adapter = adapter
    recycler.clipChildren = false
    CarouselSnapHelper().attachToRecyclerView(recycler)
    hosted.host(recycler)
  }

  override var items: Array<AndroidCarouselItem> = arrayOf()
    set(next) { field = next; needsUpdate = true }
  override var strategy: String = "multiBrowse"
  override var itemWidth: Double = 186.0
    set(next) { field = next; needsUpdate = true }
  override var shapeRadius: Double = -1.0
    set(next) { field = next; needsUpdate = true }
  override var onItemPress: Callback<(index: Double) -> Unit>? = null

  override fun afterUpdate() {
    nativeState.afterUpdate()
    if (strategy != appliedStrategy) {
      appliedStrategy = strategy
      needsUpdate = true
      recycler.layoutManager = CarouselLayoutManager(
        when (strategy) {
          "hero" -> HeroCarouselStrategy()
          "uncontained" -> UncontainedCarouselStrategy()
          else -> MultiBrowseCarouselStrategy()
        },
      )
    }
    if (!needsUpdate) return
    needsUpdate = false
    @Suppress("NotifyDataSetChanged")
    adapter.notifyDataSetChanged()
  }

  companion object : HybridAndroidCarouselSpec.Companion {
    override fun constructor(): HybridAndroidCarousel = HybridAndroidCarousel(HostedContent())
  }
}

/** Shows Material snackbars over the current activity's content. */
class HybridAndroidSnackbar : HybridAndroidSnackbarSpec() {
  override fun show(message: String, action: String, longDuration: Boolean, actionColor: Double, onResult: Callback<(actioned: Boolean) -> Unit>) {
    AndroidHost.activity.runOnUiThread {
      val root = AndroidHost.activity.findViewById<View>(android.R.id.content)
      val bar = Snackbar.make(m3Activity, root, message, if (longDuration) Snackbar.LENGTH_LONG else Snackbar.LENGTH_SHORT)
      var reported = false
      fun finish(actioned: Boolean) {
        if (reported) return
        reported = true
        onResult.callSync(actioned)
      }
      if (action.isNotEmpty()) bar.setAction(action) { finish(true) }
      themeTint(actionColor)?.let(bar::setActionTextColor)
      bar.addCallback(object : BaseTransientBottomBar.BaseCallback<Snackbar>() {
        override fun onDismissed(transientBottomBar: Snackbar?, event: Int) = finish(false)
      })
      bar.show()
    }
  }

  companion object : HybridAndroidSnackbarSpec.Companion {
    override fun constructor() = HybridAndroidSnackbar()
  }
}

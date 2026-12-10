package com.margelo.nitro.flyck_ui

import com.margelo.nitro.flyck.*

import android.content.Context
import android.content.res.ColorStateList
import android.text.Editable
import android.text.InputType
import android.text.TextWatcher
import android.text.format.DateFormat
import android.view.ContextThemeWrapper
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.widget.FrameLayout
import com.google.android.material.bottomsheet.BottomSheetDialog
import com.google.android.material.button.MaterialButton
import com.google.android.material.dialog.MaterialAlertDialogBuilder
import com.google.android.material.loadingindicator.LoadingIndicator
import com.google.android.material.materialswitch.MaterialSwitch
import com.google.android.material.progressindicator.CircularProgressIndicator
import com.google.android.material.progressindicator.LinearProgressIndicator
import com.google.android.material.slider.Slider
import com.google.android.material.textfield.MaterialAutoCompleteTextView
import com.google.android.material.textfield.TextInputEditText
import com.google.android.material.textfield.TextInputLayout
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callSync
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.NitroViewGroup
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState
import java.util.Calendar
import kotlin.math.roundToInt

/** Material 3's maximum width for a docked search bar. */
private const val DOCKED_SEARCH_MAX_WIDTH_DP = 360f

private val materialContext: Context
  get() = controlContext()

/** The Activity under Material 3, for dialogs and sheets. */
private val materialActivity: Context
  get() = dialogContext()

/**
 * Gives a field the colours Material picks for the scheme it shows now, taken from a field built
 * for that scheme. Material resolves them when a field is built, so they go stale after a
 * light/dark switch moves the field into the recreated Activity.
 */
private fun restyleField(layout: TextInputLayout, field: android.widget.EditText, style: Int) {
  val context = currentMaterial(layout)
  val template = TextInputLayout(context, null, style)
  val templateField = TextInputEditText(template.context)
  val filled = style == com.google.android.material.R.attr.textInputFilledStyle
  val stroke =
    if (filled) com.google.android.material.R.color.mtrl_filled_stroke_color
    else com.google.android.material.R.color.mtrl_outlined_stroke_color
  layout.setBoxStrokeColorStateList(context.getColorStateList(stroke))
  template.defaultHintTextColor?.let(layout::setDefaultHintTextColor)
  template.hintTextColor?.let(layout::setHintTextColor)
  layout.boxBackgroundColor = template.boxBackgroundColor
  template.endIconDrawable?.let { layout.setEndIconTintList(templateField.textColors) }
  field.setTextColor(templateField.textColors)
  field.setHintTextColor(templateField.hintTextColors)
}

private fun Context.dp(value: Float) = (value * resources.displayMetrics.density).roundToInt()

/** A MaterialSwitch sized by Yoga. */
class HybridControlSwitch
private constructor(private val hosted: HostedContent, private val control: MaterialSwitch) :
  HybridControlSwitchSpec(), NativeView, ViewOperations by hosted.state {
  override val nativeState: ViewState = hosted.state
  private var applying = false

  init {
    nativeState.bind(this)
    control.setOnCheckedChangeListener { _, checked ->
      if (applying) return@setOnCheckedChangeListener
      // Controlled: the switch shows what JavaScript says, so it goes back until the prop arrives.
      applying = true
      control.isChecked = value
      applying = false
      onChange?.callSync(checked)
    }
    hosted.host(control)
    onSchemeChange(control) {
      val template = MaterialSwitch(currentMaterial(control))
      control.thumbTintList = template.thumbTintList
      control.trackTintList = template.trackTintList
      control.thumbIconTintList = template.thumbIconTintList
      control.trackDecorationTintList = template.trackDecorationTintList
      control.setTextColor(template.textColors)
      title = title
      tintColor = tintColor
    }
  }

  override var value: Boolean = false
    set(next) { field = next; applying = true; control.isChecked = next; applying = false }
  override var title: String = ""
    set(next) {
      field = next
      // A titled switch is a list row: the title in bodyLarge at the start, the switch at the end,
      // and the whole row toggles with one ripple, as in Android's Settings.
      control.text = next
      control.contentDescription = null
      if (next.isEmpty()) {
        control.background = null
        control.setPaddingRelative(0, 0, 0, 0)
      } else {
        // The card's 16dp inset on both sides, as a ListItem's content has.
        control.setPaddingRelative(control.context.dp(16f), control.context.dp(8f), control.context.dp(16f), control.context.dp(8f))
        androidx.core.widget.TextViewCompat.setTextAppearance(control, com.google.android.material.R.style.TextAppearance_Material3_BodyLarge)
        control.setTextColor(themeColor(currentMaterial(control), com.google.android.material.R.attr.colorOnSurface))
        control.minHeight = control.context.dp(56f)
        val typed = android.util.TypedValue()
        if (currentMaterial(control).theme.resolveAttribute(android.R.attr.selectableItemBackground, typed, true)) {
          control.background = currentMaterial(control).getDrawable(typed.resourceId)
        }
      }
      control.switchPadding = control.context.dp(16f)
      hosted.invalidate()
    }
  override var disabled: Boolean = false
    set(next) { field = next; control.isEnabled = !next }
  override var tintColor: Double = -1.0
    set(next) {
      field = next
      themeTint(next)?.let { tint ->
        val checked = intArrayOf(android.R.attr.state_checked)
        control.trackTintList = ColorStateList(arrayOf(checked, intArrayOf()), intArrayOf(tint, control.trackTintList?.defaultColor ?: 0))
        // The checked thumb is the palette's on-primary, as Material's own switch draws it.
        val onPrimary = themeColor(currentMaterial(control), com.google.android.material.R.attr.colorOnPrimary)
        control.thumbTintList = ColorStateList(arrayOf(checked, intArrayOf()), intArrayOf(onPrimary, control.thumbTintList?.defaultColor ?: 0))
      }
    }
  override var onChange: Callback<(value: Boolean) -> Unit>? = null

  override fun afterUpdate() { nativeState.afterUpdate() }

  companion object : HybridControlSwitchSpec.Companion {
    override fun constructor(): HybridControlSwitch = HybridControlSwitch(HostedContent(), MaterialSwitch(materialContext))
  }
}

/** A Material Slider sized by Yoga. */
class HybridControlSlider
private constructor(private val hosted: HostedContent, private val control: Slider) :
  HybridControlSliderSpec(), NativeView, ViewOperations by hosted.state {
  override val nativeState: ViewState = hosted.state
  private var applying = false

  init {
    nativeState.bind(this)
    control.addOnChangeListener { _, next, fromUser ->
      if (fromUser && !applying) onChange?.callSync(next.toDouble())
    }
    hosted.host(control)
    onSchemeChange(control) {
      val template = Slider(currentMaterial(control))
      control.trackActiveTintList = template.trackActiveTintList
      control.trackInactiveTintList = template.trackInactiveTintList
      control.thumbTintList = template.thumbTintList
      control.haloTintList = template.haloTintList
      control.tickActiveTintList = template.tickActiveTintList
      control.tickInactiveTintList = template.tickInactiveTintList
      tintColor = tintColor
    }
  }

  private var needsUpdate = true
  override var value: Double = 0.0
    set(next) { field = next; needsUpdate = true }
  override var minimum: Double = 0.0
    set(next) { field = next; needsUpdate = true }
  override var maximum: Double = 1.0
    set(next) { field = next; needsUpdate = true }
  override var step: Double = 0.0
    set(next) { field = next; needsUpdate = true }
  override var disabled: Boolean = false
    set(next) { field = next; control.isEnabled = !next }
  override var tintColor: Double = -1.0
    set(next) {
      field = next
      themeTint(next)?.let { tint ->
        control.trackActiveTintList = ColorStateList.valueOf(tint)
        control.thumbTintList = ColorStateList.valueOf(tint)
      }
    }
  override var onChange: Callback<(value: Double) -> Unit>? = null

  override fun afterUpdate() {
    nativeState.afterUpdate()
    if (!needsUpdate) return
    needsUpdate = false
    applying = true
    // Slider throws on a value off its range or step, so set the range first and snap the value.
    val to = maximum.coerceAtLeast(minimum + 1e-6)
    control.valueFrom = minimum.toFloat()
    control.valueTo = to.toFloat()
    val range = to - minimum
    control.stepSize = if (step > 0 && (range / step) % 1.0 < 1e-6) step.toFloat() else 0f
    var snapped = value.coerceIn(minimum, to)
    if (control.stepSize > 0) snapped = minimum + ((snapped - minimum) / step).roundToInt() * step
    control.value = snapped.toFloat()
    applying = false
  }

  companion object : HybridControlSliderSpec.Companion {
    override fun constructor(): HybridControlSlider = HybridControlSlider(HostedContent(), Slider(materialContext))
  }
}

/** An exposed dropdown menu: an outlined field whose menu picks one option. */
class HybridControlPicker
private constructor(
  private val hosted: HostedContent,
  private val layout: TextInputLayout,
  private val field: MaterialAutoCompleteTextView,
) : HybridControlPickerSpec(), NativeView, ViewOperations by hosted.state {
  override val nativeState: ViewState = hosted.state

  init {
    nativeState.bind(this)
    field.inputType = InputType.TYPE_NULL
    field.setOnItemClickListener { _, _, position, _ ->
      // Controlled: the field shows what JavaScript says, so it goes back until the prop arrives.
      needsUpdate = true
      afterUpdate()
      onChange?.callSync(position.toDouble())
    }
    layout.addView(field, android.widget.LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
    layout.endIconMode = TextInputLayout.END_ICON_DROPDOWN_MENU
    hosted.host(layout)
    onSchemeChange(layout) {
      restyleField(layout, field, com.google.android.material.R.attr.textInputOutlinedExposedDropdownMenuStyle)
      needsUpdate = true
      afterUpdate()
    }
  }

  private var needsUpdate = true
  override var title: String = ""
    set(next) { field = next; needsUpdate = true }
  override var options: Array<String> = emptyArray()
    set(next) { field = next; needsUpdate = true }
  override var selectedIndex: Double = 0.0
    set(next) { field = next; needsUpdate = true }
  override var disabled: Boolean = false
    set(next) { field = next; needsUpdate = true }
  override var tintColor: Double = -1.0
    set(next) { field = next; needsUpdate = true }
  override var onChange: Callback<(index: Double) -> Unit>? = null

  override fun afterUpdate() {
    nativeState.afterUpdate()
    if (!needsUpdate) return
    needsUpdate = false
    layout.hint = title.ifEmpty { null }
    field.setSimpleItems(options)
    val index = selectedIndex.toInt()
    field.setText(options.getOrNull(index) ?: "", false)
    layout.isEnabled = !disabled
    themeTint(tintColor)?.let { layout.boxStrokeColor = it; layout.hintTextColor = ColorStateList.valueOf(it) }
    hosted.invalidate()
  }

  companion object : HybridControlPickerSpec.Companion {
    override fun constructor(): HybridControlPicker {
      val context = materialContext
      val layout = TextInputLayout(context, null, com.google.android.material.R.attr.textInputOutlinedExposedDropdownMenuStyle)
      return HybridControlPicker(HostedContent(), layout, MaterialAutoCompleteTextView(layout.context))
    }
  }
}

/** A field showing the date or time; tapping it opens Android's date and then time dialogs. */
class HybridControlDatePicker
private constructor(private val hosted: HostedContent, private val button: MaterialButton) :
  HybridControlDatePickerSpec(), NativeView, ViewOperations by hosted.state {
  override val nativeState: ViewState = hosted.state

  init {
    nativeState.bind(this)
    button.setOnClickListener { pick() }
    hosted.host(button)
  }

  private var needsUpdate = true
  override var value: Double = 0.0
    set(next) { field = next; needsUpdate = true }
  override var mode: String = "date"
    set(next) { field = next; needsUpdate = true }
  override var minimum: Double? = null
  override var maximum: Double? = null
  override var pickerStyle: String = "compact"
  override var disabled: Boolean = false
    set(next) { field = next; button.isEnabled = !next }
  override var tintColor: Double = -1.0
    set(next) { field = next; themeTint(next)?.let { button.setTextColor(it) } }
  override var onChange: Callback<(value: Double) -> Unit>? = null

  override fun afterUpdate() {
    nativeState.afterUpdate()
    if (!needsUpdate) return
    needsUpdate = false
    val context = button.context
    val date = java.util.Date(value.toLong())
    val day = DateFormat.getMediumDateFormat(context).format(date)
    val time = DateFormat.getTimeFormat(context).format(date)
    button.text = when (mode) {
      "time" -> time
      "datetime" -> "$day  $time"
      else -> day
    }
    hosted.invalidate()
  }

  /** Material's date picker, then its time picker for `datetime`; the clock follows the 24-hour setting. */
  private fun pick() {
    val activity = AndroidHost.activity
    // The pickers are dialog fragments themed by the Activity, so the wallpaper's palette goes on
    // the Activity's theme. A palette seeded from the app's primary would need Material's seeded
    // context, which breaks its text fields, so seeded pickers keep the Activity's own colours.
    if (ControlTheme.dynamic) runCatching { com.google.android.material.color.DynamicColors.applyToActivityIfAvailable(activity) }
    val manager = activity.supportFragmentManager
    if (manager.isStateSaved) return
    val calendar = Calendar.getInstance().apply { timeInMillis = value.toLong() }
    fun pickTime() {
      val picker = com.google.android.material.timepicker.MaterialTimePicker.Builder()
        .setTimeFormat(
          if (DateFormat.is24HourFormat(activity)) com.google.android.material.timepicker.TimeFormat.CLOCK_24H
          else com.google.android.material.timepicker.TimeFormat.CLOCK_12H,
        )
        .setHour(calendar.get(Calendar.HOUR_OF_DAY))
        .setMinute(calendar.get(Calendar.MINUTE))
        .build()
      picker.addOnPositiveButtonClickListener {
        calendar.set(Calendar.HOUR_OF_DAY, picker.hour)
        calendar.set(Calendar.MINUTE, picker.minute)
        onChange?.callSync(calendar.timeInMillis.toDouble())
      }
      picker.show(manager, "flyck-time")
    }
    if (mode == "time") return pickTime()
    // The date picker works in UTC midnights; the local calendar day maps to and from it.
    val utc = Calendar.getInstance(java.util.TimeZone.getTimeZone("UTC")).apply {
      clear()
      set(calendar.get(Calendar.YEAR), calendar.get(Calendar.MONTH), calendar.get(Calendar.DAY_OF_MONTH))
    }
    val constraints = com.google.android.material.datepicker.CalendarConstraints.Builder()
    val validators = mutableListOf<com.google.android.material.datepicker.CalendarConstraints.DateValidator>()
    fun utcDay(millis: Double): Long {
      val local = Calendar.getInstance().apply { timeInMillis = millis.toLong() }
      return Calendar.getInstance(java.util.TimeZone.getTimeZone("UTC")).apply {
        clear()
        set(local.get(Calendar.YEAR), local.get(Calendar.MONTH), local.get(Calendar.DAY_OF_MONTH))
      }.timeInMillis
    }
    minimum?.let { min ->
      constraints.setStart(utcDay(min))
      validators += com.google.android.material.datepicker.DateValidatorPointForward.from(utcDay(min))
    }
    maximum?.let { max ->
      constraints.setEnd(utcDay(max))
      validators += com.google.android.material.datepicker.DateValidatorPointBackward.before(utcDay(max) + 1)
    }
    if (validators.isNotEmpty()) constraints.setValidator(com.google.android.material.datepicker.CompositeDateValidator.allOf(validators))
    val picker = com.google.android.material.datepicker.MaterialDatePicker.Builder.datePicker()
      .setSelection(utc.timeInMillis)
      .setCalendarConstraints(constraints.build())
      .build()
    picker.addOnPositiveButtonClickListener { selection ->
      val picked = Calendar.getInstance(java.util.TimeZone.getTimeZone("UTC")).apply { timeInMillis = selection }
      calendar.set(picked.get(Calendar.YEAR), picked.get(Calendar.MONTH), picked.get(Calendar.DAY_OF_MONTH))
      if (mode == "datetime") pickTime() else onChange?.callSync(calendar.timeInMillis.toDouble())
    }
    picker.show(manager, "flyck-date")
  }

  companion object : HybridControlDatePickerSpec.Companion {
    override fun constructor(): HybridControlDatePicker = HybridControlDatePicker(
      HostedContent(),
      MaterialButton(materialContext, null, com.google.android.material.R.attr.materialButtonOutlinedStyle),
    )
  }
}

/** Material's linear and circular progress indicators, and its LoadingIndicator. */
class HybridControlProgress
private constructor(private val hosted: HostedContent) :
  HybridControlProgressSpec(), NativeView, ViewOperations by hosted.state {
  override val nativeState: ViewState = hosted.state
  private var shownKind = ""

  init { nativeState.bind(this) }

  private var needsUpdate = true
  override var progress: Double = -1.0
    set(next) { field = next; needsUpdate = true }
  override var variant: String = ""
    set(next) { field = next; needsUpdate = true }
  override var tintColor: Double = -1.0
    set(next) { field = next; needsUpdate = true }

  override fun afterUpdate() {
    nativeState.afterUpdate()
    if (!needsUpdate) return
    needsUpdate = false
    val kind = variant.ifEmpty { if (progress >= 0) "linear" else "circular" }
    val context = materialContext
    val tint = themeTint(tintColor)
    if (kind != shownKind) {
      shownKind = kind
      hosted.host(
        when (kind) {
          "loading" -> LoadingIndicator(context)
          "linear" -> LinearProgressIndicator(context)
          else -> CircularProgressIndicator(context).also { circle ->
            // Material draws the circle at its default size whatever box it is given, so a small
            // spinner next to a label spilled over it. Fit the circle to the box instead.
            hosted.container.addOnLayoutChangeListener { view, left, top, right, bottom, _, _, _, _ ->
              val side = minOf(right - left, bottom - top)
              if (side <= 0 || side == circle.indicatorSize || circle.parent == null) return@addOnLayoutChangeListener
              view.post {
                circle.trackThickness = maxOf((side / 10f).roundToInt(), (2 * view.resources.displayMetrics.density).roundToInt())
                circle.indicatorInset = 0
                circle.indicatorSize = side
              }
            }
          }
        },
      )
    }
    val view = (hosted.container.getChildAt(0))
    when (view) {
      is LoadingIndicator -> tint?.let { view.setIndicatorColor(it) }
      is com.google.android.material.progressindicator.BaseProgressIndicator<*> -> {
        // Changing indeterminate needs the indicator hidden.
        val indeterminate = progress < 0
        if (view.isIndeterminate != indeterminate) {
          view.visibility = View.INVISIBLE
          view.isIndeterminate = indeterminate
          view.visibility = View.VISIBLE
        }
        if (!indeterminate) view.setProgressCompat((progress.coerceIn(0.0, 1.0) * 100).roundToInt(), true)
        tint?.let { view.setIndicatorColor(it) }
      }
    }
    view.contentDescription = if (progress >= 0) "${(progress * 100).roundToInt()}%" else null
  }

  companion object : HybridControlProgressSpec.Companion {
    override fun constructor(): HybridControlProgress = HybridControlProgress(HostedContent())
  }
}

/**
 * Set when a text field moved focus on a hardware Enter's key down, so the field that took focus
 * ignores that key's up. Fields live on the main thread.
 */
private var swallowEnterUp = false

/** Reports text edits and the keyboard's action key. */
private fun watch(field: android.widget.EditText, changed: (String) -> Unit, submit: (String) -> Unit, applying: () -> Boolean) {
  // Changing the line mode or the password mask sets the same text again; only a real change is reported.
  var last = field.text?.toString() ?: ""
  field.addTextChangedListener(object : TextWatcher {
    override fun beforeTextChanged(text: CharSequence?, start: Int, count: Int, after: Int) = Unit
    override fun onTextChanged(text: CharSequence?, start: Int, before: Int, count: Int) = Unit
    override fun afterTextChanged(text: Editable?) {
      val now = text?.toString() ?: ""
      if (now == last) return
      last = now
      if (!applying()) changed(now)
    }
  })
  field.setOnEditorActionListener { view, action, _ ->
    if (action == EditorInfo.IME_ACTION_DONE || action == EditorInfo.IME_ACTION_SEARCH) {
      submit(view.text?.toString() ?: "")
    }
    false
  }
}

/**
 * Raises the keyboard for `field`, in whatever window it is shown, a bottom sheet's included. The
 * window's insets controller asks the window the field is in; the input method manager alone
 * targets the Activity's window and leaves a sheet's field without a keyboard.
 */
internal fun showKeyboard(field: View) {
  androidx.core.view.ViewCompat.getWindowInsetsController(field)?.show(androidx.core.view.WindowInsetsCompat.Type.ime())
  field.context.getSystemService(InputMethodManager::class.java)?.showSoftInput(field, InputMethodManager.SHOW_IMPLICIT)
}

/** A Material outlined TextInputLayout; `secure` hides the text and adds the show-password toggle. */
class HybridControlTextField
private constructor(
  private val hosted: HostedContent,
  private val layout: TextInputLayout,
  private val field: TextInputEditText,
) : HybridControlTextFieldSpec(), NativeView, ViewOperations by hosted.state {
  override val nativeState: ViewState = hosted.state
  private var applying = false

  init {
    nativeState.bind(this)
    layout.addView(field, android.widget.LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
    field.imeOptions = EditorInfo.IME_ACTION_DONE
    // A multiline field grows a line at a time, so Yoga measures it again when the count changes.
    field.addTextChangedListener(object : TextWatcher {
      override fun beforeTextChanged(text: CharSequence?, start: Int, count: Int, after: Int) = Unit
      override fun onTextChanged(text: CharSequence?, start: Int, before: Int, count: Int) = Unit
      override fun afterTextChanged(text: Editable?) {
        // Measuring wraps the new text, so a multiline field is measured again on every change,
        // whether it was typed or set from JavaScript.
        if (multiline) hosted.invalidate()
        revealCaret()
      }
    })
    // A global listener, so the listener TextInputLayout's end icons put on the field stays.
    field.viewTreeObserver.addOnGlobalFocusChangeListener { _, now -> if (now === field) revealCaret() }
    // Again once the keyboard has finished opening, when the visible area is final. Scrolling to
    // the caret only moves when it is hidden, so a second call does nothing.
    androidx.core.view.ViewCompat.setWindowInsetsAnimationCallback(
      layout,
      object : androidx.core.view.WindowInsetsAnimationCompat.Callback(DISPATCH_MODE_CONTINUE_ON_SUBTREE) {
        override fun onProgress(
          insets: androidx.core.view.WindowInsetsCompat,
          running: MutableList<androidx.core.view.WindowInsetsAnimationCompat>,
        ) = insets

        override fun onEnd(animation: androidx.core.view.WindowInsetsAnimationCompat) {
          if (animation.typeMask and androidx.core.view.WindowInsetsCompat.Type.ime() != 0) scrollToCaret()
        }
      },
    )
    watch(field, { onChangeText?.callSync(it) }, { onSubmit?.callSync(it) }) { applying }
    layout.addOnAttachStateChangeListener(object : View.OnAttachStateChangeListener {
      override fun onViewAttachedToWindow(view: View) { if (autoFocus && !focusedOnce) { focusedOnce = true; focusWhenShown() } }
      override fun onViewDetachedFromWindow(view: View) = Unit
    })
    onSchemeChange(layout) {
      restyleField(layout, field, com.google.android.material.R.attr.textInputOutlinedStyle)
      tintColor = tintColor
    }
    // A return key other than done submits too; `next` leaves moving focus to JavaScript.
    field.setOnEditorActionListener { view, action, event ->
      when (action) {
        EditorInfo.IME_ACTION_DONE, EditorInfo.IME_ACTION_GO, EditorInfo.IME_ACTION_SEARCH, EditorInfo.IME_ACTION_SEND -> {
          onSubmit?.callSync(view.text?.toString() ?: "")
          false
        }
        EditorInfo.IME_ACTION_NEXT -> {
          onSubmit?.callSync(view.text?.toString() ?: "")
          // A hardware Enter acts on key down. Its key up reaches the field JavaScript just
          // focused, which would move focus on again by itself.
          if (event?.keyCode == KeyEvent.KEYCODE_ENTER && event.action == KeyEvent.ACTION_DOWN) swallowEnterUp = true
          true
        }
        else -> false
      }
    }
    field.setOnKeyListener { _, keyCode, event ->
      if (keyCode == KeyEvent.KEYCODE_ENTER && event.action == KeyEvent.ACTION_UP && swallowEnterUp) {
        swallowEnterUp = false
        true
      } else false
    }
    hosted.host(layout)
  }

  override var returnKeyType: String = "default"
    set(next) {
      field = next
      this.field.imeOptions = when (next) {
        "next" -> EditorInfo.IME_ACTION_NEXT
        "go" -> EditorInfo.IME_ACTION_GO
        "search" -> EditorInfo.IME_ACTION_SEARCH
        "send" -> EditorInfo.IME_ACTION_SEND
        else -> EditorInfo.IME_ACTION_DONE
      }
    }

  override fun focus(): Boolean {
    val focused = field.requestFocus()
    if (focused) showKeyboard(field)
    return focused
  }

  /**
   * Scrolls the scroll view the field is in so the caret stays a line above the keyboard, as Keep
   * does while typing at the end of a long note. It runs after the field grows to its new height,
   * and again once the keyboard has finished opening.
   */
  private fun revealCaret() {
    if (!field.hasFocus()) return
    field.postDelayed({ scrollToCaret() }, 16)
  }

  private fun scrollToCaret() {
    if (!field.hasFocus() || !field.isAttachedToWindow) return
    val text = field.layout ?: return
    var ancestor = field.parent
    while (ancestor != null && ancestor !is android.widget.ScrollView) ancestor = ancestor.parent
    val scroll = ancestor as? android.widget.ScrollView ?: return
    val line = text.getLineForOffset(field.selectionEnd.coerceAtLeast(0))
    val fieldAt = IntArray(2).also(field::getLocationInWindow)
    val caretBottom = fieldAt[1] + field.totalPaddingTop - field.scrollY + text.getLineBottom(line) + field.lineHeight
    val scrollAt = IntArray(2).also(scroll::getLocationInWindow)
    val insets = androidx.core.view.ViewCompat.getRootWindowInsets(scroll)
    val ime = insets?.getInsets(androidx.core.view.WindowInsetsCompat.Type.ime())?.bottom ?: 0
    val windowHeight = scroll.rootView.height
    val visibleBottom = minOf(scrollAt[1] + scroll.height - scroll.paddingBottom, windowHeight - ime)
    if (caretBottom > visibleBottom) scroll.smoothScrollBy(0, caretBottom - visibleBottom)
  }

  override var autoFocus: Boolean = false
    set(next) {
      val was = field
      field = next
      if (next && !was && !focusedOnce && layout.isAttachedToWindow) { focusedOnce = true; focusWhenShown() }
    }

  /**
   * Focuses the field once its window has focus. A field in a bottom sheet is shown in the sheet's
   * own window, which only takes focus after the sheet opens; asking for the keyboard before that
   * does nothing.
   */
  private fun focusWhenShown() {
    if (layout.hasWindowFocus()) {
      layout.post { focus() }
      return
    }
    val observer = layout.viewTreeObserver
    observer.addOnWindowFocusChangeListener(object : android.view.ViewTreeObserver.OnWindowFocusChangeListener {
      override fun onWindowFocusChanged(hasFocus: Boolean) {
        if (!hasFocus) return
        if (layout.viewTreeObserver.isAlive) layout.viewTreeObserver.removeOnWindowFocusChangeListener(this)
        layout.post { focus() }
      }
    })
  }

  override var fontSize: Double = 0.0
    set(next) { field = next; needsUpdate = true }
  override var fontWeight: String = ""
    set(next) { field = next; needsUpdate = true }

  private var focusedOnce = false
  private val defaultPadding = intArrayOf(field.paddingLeft, field.paddingTop, field.paddingRight, field.paddingBottom)
  private val defaultMinHeight = field.minimumHeight
  private val defaultTextSize = field.textSize

  private var needsUpdate = true
  override var value: String = ""
    set(next) {
      field = next
      if (this.field.text?.toString() != next) { applying = true; this.field.setText(next); this.field.setSelection(next.length); applying = false }
    }
  override var placeholder: String = ""
    set(next) { field = next; needsUpdate = true }
  private var appliedWraps: Boolean? = null
  private var appliedSecure = false
  override var secure: Boolean = false
    set(next) { field = next; needsUpdate = true }
  override var disabled: Boolean = false
    set(next) { field = next; layout.isEnabled = !next }
  override var keyboardType: String = "default"
    set(next) { field = next; needsUpdate = true }
  override var tintColor: Double = -1.0
    set(next) {
      field = next
      themeTint(next)?.let { layout.boxStrokeColor = it; layout.hintTextColor = ColorStateList.valueOf(it) }
    }
  override var autoComplete: String = ""
    set(next) { field = next; needsUpdate = true }
  override var autoCapitalize: String = ""
    set(next) { field = next; needsUpdate = true }
  override var autoCorrect: String = ""
    set(next) { field = next; needsUpdate = true }
  override var clearButton: Boolean = false
    set(next) { field = next; needsUpdate = true }
  override var multiline: Boolean = false
    set(next) { field = next; needsUpdate = true }
  override var maxLines: Double = 0.0
    set(next) { field = next; needsUpdate = true }
  override var label: String = ""
    set(next) { field = next; needsUpdate = true }
  override var error: String = ""
    set(next) { field = next; needsUpdate = true }
  override var helper: String = ""
    set(next) { field = next; needsUpdate = true }
  override var borderless: Boolean = false
    set(next) { field = next; needsUpdate = true }
  override var onChangeText: Callback<(text: String) -> Unit>? = null
  override var onSubmit: Callback<(text: String) -> Unit>? = null

  override fun afterUpdate() {
    nativeState.afterUpdate()
    if (!needsUpdate) return
    needsUpdate = false
    // A secure field is always one masked line: a multiline field drops the password transformation.
    val wraps = multiline && !secure
    val variation = when {
      secure || autoComplete == "password" || autoComplete == "newPassword" -> InputType.TYPE_TEXT_VARIATION_PASSWORD
      keyboardType == "email" || autoComplete == "email" -> InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS
      keyboardType == "url" -> InputType.TYPE_TEXT_VARIATION_URI
      autoComplete == "name" -> InputType.TYPE_TEXT_VARIATION_PERSON_NAME
      else -> 0
    }
    var flags = when (autoCapitalize) {
      "sentences" -> InputType.TYPE_TEXT_FLAG_CAP_SENTENCES
      "words" -> InputType.TYPE_TEXT_FLAG_CAP_WORDS
      "characters" -> InputType.TYPE_TEXT_FLAG_CAP_CHARACTERS
      else -> 0
    }
    flags = flags or when (autoCorrect) {
      "on" -> InputType.TYPE_TEXT_FLAG_AUTO_CORRECT
      "off" -> InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS
      else -> 0
    }
    if (wraps) flags = flags or InputType.TYPE_TEXT_FLAG_MULTI_LINE
    field.inputType = when {
      variation == InputType.TYPE_TEXT_VARIATION_PASSWORD -> InputType.TYPE_CLASS_TEXT or variation
      keyboardType == "number" || autoComplete == "oneTimeCode" -> InputType.TYPE_CLASS_NUMBER or
        (if (keyboardType == "number") InputType.TYPE_NUMBER_FLAG_DECIMAL else 0)
      keyboardType == "phone" || autoComplete == "tel" -> InputType.TYPE_CLASS_PHONE
      else -> InputType.TYPE_CLASS_TEXT or variation or flags
    }
    // setSingleLine replaces the transformation method, which would drop a password mask, so it
    // runs only when the line mode changes; a field that becomes secure is masked afterwards.
    if (appliedWraps != wraps) {
      field.isSingleLine = !wraps
      appliedWraps = wraps
    }
    if (secure && !appliedSecure) field.transformationMethod = android.text.method.PasswordTransformationMethod.getInstance()
    appliedSecure = secure
    if (wraps) {
      field.minLines = 1
      field.maxLines = if (maxLines > 0) maxLines.toInt() else Int.MAX_VALUE
      field.isVerticalScrollBarEnabled = true
    }
    if (android.os.Build.VERSION.SDK_INT >= 26) {
      val hint = when (autoComplete) {
        "username" -> View.AUTOFILL_HINT_USERNAME
        "email" -> View.AUTOFILL_HINT_EMAIL_ADDRESS
        "password" -> View.AUTOFILL_HINT_PASSWORD
        "newPassword" -> "newPassword"
        "oneTimeCode" -> "smsOTPCode"
        "name" -> View.AUTOFILL_HINT_NAME
        "tel" -> View.AUTOFILL_HINT_PHONE
        else -> null
      }
      if (hint != null) field.setAutofillHints(hint)
      field.importantForAutofill = when {
        autoComplete == "off" -> View.IMPORTANT_FOR_AUTOFILL_NO
        hint != null -> View.IMPORTANT_FOR_AUTOFILL_YES
        else -> View.IMPORTANT_FOR_AUTOFILL_AUTO
      }
    }
    layout.endIconMode = when {
      secure -> TextInputLayout.END_ICON_PASSWORD_TOGGLE
      clearButton -> TextInputLayout.END_ICON_CLEAR_TEXT
      else -> TextInputLayout.END_ICON_NONE
    }
    // A borderless field has no box, so no outline and no floating label: the placeholder is a
    // plain hint, as in a chat composer.
    layout.boxStrokeWidth = if (borderless) 0 else (layout.resources.displayMetrics.density).toInt().coerceAtLeast(1)
    layout.boxStrokeWidthFocused = if (borderless) 0 else (2 * layout.resources.displayMetrics.density).toInt()
    layout.isHintEnabled = !borderless
    if (borderless) {
      layout.hint = null
      field.hint = placeholder.ifEmpty { null }
      field.background = null
      // No box, so none of the box's 56dp height or 16dp padding: the field is as tall as its text
      // and lines up with the text around it.
      field.minHeight = 0
      field.minimumHeight = 0
      field.setPadding(0, 0, 0, 0)
    } else if (label.isNotEmpty()) {
      layout.hint = label
      layout.placeholderText = placeholder.ifEmpty { null }
    } else {
      layout.hint = placeholder.ifEmpty { null }
      layout.placeholderText = null
    }
    // A borderless field sits in a container that draws its own background, such as a composer.
    if (!borderless) {
      field.minimumHeight = defaultMinHeight
      field.minHeight = defaultMinHeight
      field.setPadding(defaultPadding[0], defaultPadding[1], defaultPadding[2], defaultPadding[3])
    }
    // Sizes are in sp, so the text follows the system font size.
    if (fontSize > 0) field.setTextSize(android.util.TypedValue.COMPLEX_UNIT_SP, fontSize.toFloat())
    else field.setTextSize(android.util.TypedValue.COMPLEX_UNIT_PX, defaultTextSize)
    val weight = when (fontWeight) {
      "medium" -> 500
      "semibold" -> 600
      "bold" -> 700
      "regular" -> 400
      else -> 0
    }
    field.typeface = when {
      weight == 0 -> android.graphics.Typeface.DEFAULT
      android.os.Build.VERSION.SDK_INT >= 28 -> android.graphics.Typeface.create(android.graphics.Typeface.DEFAULT, weight, false)
      weight >= 600 -> android.graphics.Typeface.DEFAULT_BOLD
      else -> android.graphics.Typeface.DEFAULT
    }
    layout.boxBackgroundMode = if (borderless) TextInputLayout.BOX_BACKGROUND_NONE else TextInputLayout.BOX_BACKGROUND_OUTLINE
    layout.isErrorEnabled = error.isNotEmpty()
    layout.error = error.ifEmpty { null }
    layout.isHelperTextEnabled = helper.isNotEmpty() && error.isEmpty()
    layout.helperText = if (error.isEmpty()) helper.ifEmpty { null } else null
    hosted.invalidate()
  }

  companion object : HybridControlTextFieldSpec.Companion {
    override fun constructor(): HybridControlTextField {
      val layout = TextInputLayout(materialContext, null, com.google.android.material.R.attr.textInputOutlinedStyle)
      return HybridControlTextField(HostedContent(), layout, TextInputEditText(layout.context))
    }
  }
}

/**
 * A Material 3 search field: a full-width pill like SearchBar, or with `docked` the docked
 * search bar's outlined field, at most 360dp wide and anchored in place.
 */
class HybridControlSearchBar
private constructor(
  private val hosted: HostedContent,
  private val layout: TextInputLayout,
  private val field: TextInputEditText,
) : HybridControlSearchBarSpec(), NativeView, ViewOperations by hosted.state {
  override val nativeState: ViewState = hosted.state
  private var applying = false

  init {
    nativeState.bind(this)
    layout.addView(field, android.widget.LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
    field.imeOptions = EditorInfo.IME_ACTION_SEARCH
    field.isSingleLine = true
    field.inputType = InputType.TYPE_CLASS_TEXT
    layout.startIconDrawable = layout.context.getDrawable(android.R.drawable.ic_menu_search)
    layout.endIconMode = TextInputLayout.END_ICON_CLEAR_TEXT
    layout.isHintEnabled = false
    watch(field, { onChangeText?.callSync(it) }, { onSubmit?.callSync(it) }) { applying }
    onSchemeChange(layout) {
      restyleField(layout, field, com.google.android.material.R.attr.textInputFilledStyle)
      needsUpdate = true
      afterUpdate()
    }
    hosted.host(layout)
  }

  private var focusedOnce = false
  private val defaultPadding = intArrayOf(field.paddingLeft, field.paddingTop, field.paddingRight, field.paddingBottom)
  private val defaultMinHeight = field.minimumHeight
  private val defaultTextSize = field.textSize

  private var needsUpdate = true
  override var value: String = ""
    set(next) {
      field = next
      if (this.field.text?.toString() != next) { applying = true; this.field.setText(next); applying = false }
    }
  override var placeholder: String = ""
    set(next) { field = next; this.field.hint = next }
  override var docked: Boolean = false
    set(next) { field = next; needsUpdate = true }
  override var tintColor: Double = -1.0
    set(next) { field = next; needsUpdate = true }
  override var onChangeText: Callback<(text: String) -> Unit>? = null
  override var onSubmit: Callback<(text: String) -> Unit>? = null

  override fun afterUpdate() {
    nativeState.afterUpdate()
    if (!needsUpdate) return
    needsUpdate = false
    val context = currentMaterial(layout)
    val radius = context.dp(28f).toFloat()
    layout.setBoxCornerRadii(radius, radius, radius, radius)
    val typed = android.util.TypedValue()
    fun color(id: Int) = if (context.theme.resolveAttribute(id, typed, true)) typed.data else 0
    if (docked) {
      // The docked bar: an outlined field that keeps its place and width.
      layout.boxBackgroundMode = TextInputLayout.BOX_BACKGROUND_OUTLINE
      layout.boxStrokeColor = themeTint(tintColor) ?: color(com.google.android.material.R.attr.colorOutline)
      layout.boxBackgroundColor = color(com.google.android.material.R.attr.colorSurface)
      layout.contentDescription = "docked search bar"
    } else {
      layout.boxBackgroundMode = TextInputLayout.BOX_BACKGROUND_FILLED
      layout.boxBackgroundColor = color(com.google.android.material.R.attr.colorSurfaceContainerHigh)
      layout.boxStrokeWidth = 0
      layout.boxStrokeWidthFocused = 0
      layout.contentDescription = "search bar"
    }
    val params = layout.layoutParams as FrameLayout.LayoutParams
    params.width = if (docked) context.dp(DOCKED_SEARCH_MAX_WIDTH_DP) else ViewGroup.LayoutParams.MATCH_PARENT
    layout.layoutParams = params
    hosted.invalidate()
  }

  companion object : HybridControlSearchBarSpec.Companion {
    override fun constructor(): HybridControlSearchBar {
      val layout = TextInputLayout(materialContext, null, com.google.android.material.R.attr.textInputFilledStyle)
      return HybridControlSearchBar(HostedContent(), layout, TextInputEditText(layout.context))
    }
  }
}

/** Shows its children in a BottomSheetDialog while `open`; the view returns to its place, hidden, when it closes. */
class HybridControlBottomSheet
private constructor(override val nativeState: ViewState) :
  HybridControlBottomSheetSpec(), NativeView, ViewOperations by nativeState {
  private var dialog: BottomSheetDialog? = null
  private var home: ViewGroup? = null

  init {
    nativeState.bind(this)
    nativeState.view.visibility = View.GONE
  }

  /** Closing also happens here, not only in `afterUpdate`: a sheet unmounted while open gets no update. */
  override var open: Boolean = false
    set(value) {
      field = value
      val sheet = dialog ?: return
      if (!value) AndroidHost.activity.runOnUiThread { if (dialog === sheet && !open) close(sheet, reporting = false) }
    }
  override var detents: Array<String> = emptyArray()
  override var onDismiss: Callback<() -> Unit>? = null

  /**
   * A sheet unmounted while open: the view lives in the dialog, so the renderer's removal from its
   * parent does not reach it and the dialog would stay on screen. Like the iOS object's `deinit`,
   * this dismisses the dialog once the unmounted object is released.
   */
  override fun dispose() {
    val sheet = dialog
    dialog = null
    if (sheet != null) {
      AndroidHost.activity.runOnUiThread {
        sheet.setOnDismissListener(null)
        if (sheet.isShowing) sheet.dismiss()
      }
    }
    super.dispose()
  }

  override fun afterUpdate() {
    nativeState.afterUpdate()
    if (open && dialog == null) present()
    if (!open) dialog?.let { close(it, reporting = false) }
  }

  private fun present() {
    val view = nativeState.view
    home = view.parent as? ViewGroup
    home?.removeView(view)
    view.visibility = View.VISIBLE
    val sheet = BottomSheetDialog(materialActivity)
    // Sizes the content to its Yoga frame: the dialog would otherwise stretch it to the screen.
    val frame = object : FrameLayout(sheet.context) {
      override fun onMeasure(widthSpec: Int, heightSpec: Int) {
        val unspecified = MeasureSpec.makeMeasureSpec(0, MeasureSpec.UNSPECIFIED)
        view.measure(unspecified, unspecified)
        setMeasuredDimension(MeasureSpec.getSize(widthSpec), view.measuredHeight + context.dp(24f))
      }

      override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
        view.layout(0, 0, view.measuredWidth, view.measuredHeight)
      }
    }
    frame.addView(view)
    // Material's drag handle above the content, as the iOS sheet shows its grabber.
    val column = android.widget.LinearLayout(sheet.context).apply { orientation = android.widget.LinearLayout.VERTICAL }
    // The handle keeps its touch target but no more height than that above the content.
    column.addView(
      com.google.android.material.bottomsheet.BottomSheetDragHandleView(sheet.context).apply { minimumHeight = sheet.context.dp(32f) },
      android.widget.LinearLayout.LayoutParams(android.view.ViewGroup.LayoutParams.MATCH_PARENT, sheet.context.dp(32f)),
    )
    column.addView(frame)
    sheet.setContentView(column)
    sheet.behavior.skipCollapsed = detents.isNotEmpty() && detents.all { it == "large" }
    sheet.setOnDismissListener { if (dialog === sheet) close(sheet, reporting = true) }
    dialog = sheet
    // A field in the sheet raises the keyboard in the sheet's window, and the sheet rises above it.
    sheet.window?.setSoftInputMode(
      android.view.WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE or
        android.view.WindowManager.LayoutParams.SOFT_INPUT_STATE_UNSPECIFIED,
    )
    sheet.show()
    tintSheet(sheet)
  }

  /** Puts the view back where the renderer placed it, and reports a dismissal the user made. */
  private fun close(sheet: BottomSheetDialog, reporting: Boolean) {
    dialog = null
    if (sheet.isShowing) sheet.dismiss()
    val view = nativeState.view
    (view.parent as? ViewGroup)?.removeView(view)
    view.visibility = View.GONE
    home?.addView(view)
    if (reporting) onDismiss?.callSync()
  }

  companion object : HybridControlBottomSheetSpec.Companion {
    override fun constructor(): HybridControlBottomSheet =
      HybridControlBottomSheet(ViewState(NitroViewGroup(AndroidHost.context)))
  }
}

/** Material alert dialogs, and Material dialogs listing actions, reporting the chosen index once. */
class HybridControlDialogs : HybridControlDialogsSpec() {
  override fun show(
    style: String,
    title: String,
    message: String,
    actions: Array<ControlDialogAction>,
    tintColor: Double,
    onResult: Callback<(index: Double) -> Unit>,
  ) {
    AndroidHost.activity.runOnUiThread {
      var reported = false
      fun finish(index: Int) {
        if (reported) return
        reported = true
        // An action's `onPress` can throw in JavaScript; that must not escape the click listener.
        try {
          onResult.callSync(index.toDouble())
        } catch (error: Throwable) {
          android.util.Log.e("flyck", "A dialog action's onPress threw.", error)
        }
      }
      val all = if (actions.isEmpty()) arrayOf(ControlDialogAction("OK", "normal")) else actions
      val cancel = all.indexOfFirst { it.role == "cancel" }
      val listed = all.indices.filter { it != cancel }
      if (style == "actionSheet") {
        showActionSheet(title, message, all, listed, ::finish)
        return@runOnUiThread
      }
      val builder = MaterialAlertDialogBuilder(materialActivity)
      if (title.isNotEmpty()) builder.setTitle(title)
      if (listed.size > 2) {
        // An alert with more actions than buttons lists them; a message would replace the list.
        if (message.isNotEmpty()) builder.setTitle(listOf(title, message).filter { it.isNotEmpty() }.joinToString("\n"))
        val error = themeColor(materialActivity, androidx.appcompat.R.attr.colorError, android.graphics.Color.RED)
        val labels = listed.map { index ->
          val label = android.text.SpannableString(all[index].title)
          if (all[index].role == "destructive") label.setSpan(android.text.style.ForegroundColorSpan(error), 0, label.length, 0)
          label as CharSequence
        }.toTypedArray()
        builder.setItems(labels) { _, which -> finish(listed[which]) }
      } else {
        if (message.isNotEmpty()) builder.setMessage(message)
        listed.getOrNull(0)?.let { index -> builder.setPositiveButton(all[index].title) { _, _ -> finish(index) } }
        listed.getOrNull(1)?.let { index -> builder.setNeutralButton(all[index].title) { _, _ -> finish(index) } }
      }
      if (cancel >= 0) builder.setNegativeButton(all[cancel].title) { _, _ -> finish(cancel) }
      builder.setOnDismissListener { finish(-1) }
      val dialog = builder.show()
      run {
        themeTint(tintColor)?.let { tint ->
          for (which in intArrayOf(android.content.DialogInterface.BUTTON_POSITIVE, android.content.DialogInterface.BUTTON_NEUTRAL, android.content.DialogInterface.BUTTON_NEGATIVE)) {
            dialog.getButton(which)?.setTextColor(tint)
          }
        }
      }
    }
  }

  /**
   * A modal bottom sheet listing the actions, as Material action sheets are: a drag handle, the
   * title and message as their own lines, 56dp rows with a ripple, destructive rows in the error
   * colour. There is no cancel row; the scrim, a swipe down and back dismiss it, reporting the
 * cancel action when there is one.
   */
  private fun showActionSheet(
    title: String,
    message: String,
    all: Array<ControlDialogAction>,
    listed: List<Int>,
    finish: (Int) -> Unit,
  ) {
    val context = materialActivity
    val sheet = BottomSheetDialog(context)
    val density = context.resources.displayMetrics.density
    fun dp(value: Int) = (value * density).toInt()
    val column = android.widget.LinearLayout(context).apply {
      orientation = android.widget.LinearLayout.VERTICAL
      setPadding(0, 0, 0, dp(16))
    }
    column.addView(com.google.android.material.bottomsheet.BottomSheetDragHandleView(context))
    fun text(value: String, appearance: Int, color: Int, bottom: Int) = android.widget.TextView(context).apply {
      text = value
      setTextAppearance(appearance)
      setTextColor(color)
      setPadding(dp(24), 0, dp(24), dp(bottom))
    }
    val onSurface = themeColor(context, com.google.android.material.R.attr.colorOnSurface)
    val onSurfaceVariant = themeColor(context, com.google.android.material.R.attr.colorOnSurfaceVariant)
    val error = themeColor(context, androidx.appcompat.R.attr.colorError, android.graphics.Color.RED)
    if (title.isNotEmpty()) column.addView(text(title, com.google.android.material.R.style.TextAppearance_Material3_TitleMedium, onSurface, if (message.isEmpty()) 8 else 4))
    if (message.isNotEmpty()) column.addView(text(message, com.google.android.material.R.style.TextAppearance_Material3_BodyMedium, onSurfaceVariant, 8))
    val ripple = android.util.TypedValue().let { typed ->
      if (context.theme.resolveAttribute(android.R.attr.selectableItemBackground, typed, true)) typed.resourceId else 0
    }
    var picked = false
    for (index in listed) {
      val action = all[index]
      val row = text(action.title, com.google.android.material.R.style.TextAppearance_Material3_BodyLarge, if (action.role == "destructive") error else onSurface, 0)
      row.minHeight = dp(56)
      row.gravity = android.view.Gravity.CENTER_VERTICAL
      if (ripple != 0) row.setBackgroundResource(ripple)
      row.isClickable = true
      row.setOnClickListener {
        picked = true
        sheet.dismiss()
        finish(index)
      }
      column.addView(row)
    }
    sheet.setContentView(column)
    // Dismissing runs the cancel action, as tapping outside an iOS action sheet does.
    sheet.setOnDismissListener { if (!picked) finish(all.indexOfFirst { it.role == "cancel" }) }
    sheet.show()
    tintSheet(sheet)
  }

  companion object : HybridControlDialogsSpec.Companion {
    override fun constructor() = HybridControlDialogs()
  }
}

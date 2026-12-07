package com.margelo.nitro.flyck_ui

import com.margelo.nitro.flyck.*

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.drawable.Drawable
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.text.TextUtils
import android.view.GestureDetector
import android.view.Gravity
import android.view.HapticFeedbackConstants
import android.view.MotionEvent
import android.view.VelocityTracker
import android.view.View
import android.view.ViewConfiguration
import android.view.ViewGroup
import android.view.animation.DecelerateInterpolator
import android.widget.BaseAdapter
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import androidx.appcompat.widget.ListPopupWindow
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.accessibility.AccessibilityNodeInfoCompat.AccessibilityActionCompat
import com.margelo.nitro.core.callSync
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.NitroViewGroup
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

private fun View.dp(value: Float) = (value * resources.displayMetrics.density).roundToInt()

/**
 * Shows a control's entries in a Material 3 menu: the palette's surfaceContainerHigh with 4dp corners,
 * 48dp items, and destructive items whose title and icon take the error colour. With `x` and `y`
 * the menu opens at that point in `anchor`, as a long press does; otherwise below `anchor`.
 */
internal fun showActionMenu(
  anchor: View,
  actions: Array<ControlMenuAction>,
  x: Float? = null,
  y: Float? = null,
  open: () -> Unit,
  dismissed: () -> Unit = {},
  select: (Int) -> Unit,
) {
  if (actions.isEmpty()) return
  val context = currentMaterial(anchor)
  // One step above the surfaceContainer that list cards use, so the menu reads as lifted over them.
  val surface = themeColor(context, com.google.android.material.R.attr.colorSurfaceContainerHigh)
  val onSurface = themeColor(context, com.google.android.material.R.attr.colorOnSurface)
  val onSurfaceVariant = themeColor(context, com.google.android.material.R.attr.colorOnSurfaceVariant)
  val error = themeColor(context, androidx.appcompat.R.attr.colorError)
  val hasIcons = actions.any { action -> action.icon?.let { drawableId(anchor.context, it) != 0 } == true }
  val textSize = 14f
  val paint = Paint().apply { this.textSize = textSize * anchor.resources.displayMetrics.scaledDensity }
  val widest = actions.maxOf { paint.measureText(it.title) }
  val padding = anchor.dp(12f)
  val iconSize = anchor.dp(24f)
  val contentWidth = widest.roundToInt() + padding * 2 + (if (hasIcons) iconSize + padding else 0)
  // At a touch point the menu hangs from a 1px view placed there, so it flips above the finger near
  // the bottom of the screen and keeps to the screen near its edges, as Material's menus do.
  val decor = anchor.rootView as? android.widget.FrameLayout
  val point = if (x != null && y != null && decor != null) {
    val anchorAt = IntArray(2).also(anchor::getLocationInWindow)
    val decorAt = IntArray(2).also(decor::getLocationInWindow)
    View(context).also { view ->
      decor.addView(view, android.widget.FrameLayout.LayoutParams(1, 1))
      view.translationX = (anchorAt[0] - decorAt[0] + x)
      view.translationY = (anchorAt[1] - decorAt[1] + y)
    }
  } else null
  val popup = ListPopupWindow(context)
  popup.anchorView = point ?: anchor
  popup.setOnDismissListener {
    point?.let { decor?.removeView(it) }
    dismissed()
  }
  popup.isModal = true
  // Material's 8dp above and below the items, inside the 4dp-cornered surface.
  popup.setBackgroundDrawable(
    GradientDrawable().apply {
      setColor(surface)
      cornerRadius = anchor.dp(4f).toFloat()
      if (Build.VERSION.SDK_INT >= 29) setPadding(0, anchor.dp(8f), 0, anchor.dp(8f))
    },
  )
  popup.width = contentWidth.coerceIn(anchor.dp(112f), anchor.dp(280f))
  popup.setAdapter(object : BaseAdapter() {
    override fun getCount() = actions.size
    override fun getItem(position: Int) = actions[position]
    override fun getItemId(position: Int) = position.toLong()
    override fun isEnabled(position: Int) = actions[position].disabled != true
    override fun areAllItemsEnabled() = actions.none { it.disabled == true }
    override fun getView(position: Int, convertView: View?, parent: ViewGroup): View {
      val action = actions[position]
      val destructive = action.destructive == true
      val row = LinearLayout(context).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
        minimumHeight = anchor.dp(48f)
        setPadding(padding, 0, padding, 0)
        alpha = if (action.disabled == true) 0.38f else 1f
      }
      if (hasIcons) {
        val icon = ImageView(context)
        action.icon?.let { name -> drawableId(anchor.context, name).takeIf { it != 0 }?.let { icon.setImageDrawable(context.getDrawable(it)) } }
        icon.setColorFilter(if (destructive) error else onSurfaceVariant)
        row.addView(icon, LinearLayout.LayoutParams(iconSize, iconSize).apply { marginEnd = padding })
      }
      row.addView(
        TextView(context).apply {
          text = action.title
          this.textSize = textSize
          typeface = android.graphics.Typeface.create("sans-serif-medium", android.graphics.Typeface.NORMAL)
          setTextColor(if (destructive) error else onSurface)
          maxLines = 1
          ellipsize = TextUtils.TruncateAt.END
        },
        LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f),
      )
      return row
    }
  })
  popup.setOnItemClickListener { _, _, position, _ ->
    popup.dismiss()
    select(position)
  }
  open()
  // The point view is laid out on the next pass; the menu opens once it has its place.
  val show = {
    popup.show()
    popup.listView?.divider = null
  }
  if (point != null) point.post { show() } else show()
}

/**
 * The view TalkBack lands on for a row: the first pressable view under `group`, or `group` itself.
 * Menu and swipe actions are added to it as custom accessibility actions.
 */
internal fun accessibilityTarget(group: ViewGroup): View {
  val queue = ArrayDeque<View>()
  for (index in 0 until group.childCount) queue.add(group.getChildAt(index))
  while (queue.isNotEmpty()) {
    val view = queue.removeFirst()
    if (view.isClickable) return view
    if (view is ViewGroup) for (index in 0 until view.childCount) queue.add(view.getChildAt(index))
  }
  return group
}

/**
 * The action labels each target view has from any owner, so nested menu and swipe actions don't
 * repeat. Owners are held weakly: an owner is the target's ancestor, so a strong value would keep
 * the weak key alive for good.
 */
private val targetLabels = java.util.WeakHashMap<View, MutableMap<String, java.lang.ref.WeakReference<AccessibilityActions>>>()


/** Custom accessibility actions on a row's target view, replaced as a whole when they change. */
internal class AccessibilityActions(private val owner: ViewGroup) {
  init {
    // The accessibility module reports this count to tests that catch rows kept alive.
    AccessibilityTargets.count = { targetLabels.size }
  }
  private var target: View? = null
  private val ids = mutableListOf<Int>()
  var actions: List<Pair<String, () -> Unit>> = emptyList()
    set(value) { field = value; apply(force = true) }

  fun apply(force: Boolean = false) {
    if (!owner.isAttachedToWindow) return
    val next = accessibilityTarget(owner)
    if (!force && next === target) return
    release()
    target = next
    val labels = targetLabels.getOrPut(next) { mutableMapOf() }
    for ((label, run) in actions) {
      // The innermost owner lays out first and keeps a label; an outer one with the same label skips it.
      val holder = labels[label]?.get()
      if (holder != null && holder !== this) continue
      labels[label] = java.lang.ref.WeakReference(this)
      ids += ViewCompat.addAccessibilityAction(next, label) { _, _ -> run(); true }
    }
  }

  /** Removes the actions and this owner's labels from the target, dropping a target left with none. */
  fun release() {
    val old = target ?: return
    ids.forEach { ViewCompat.removeAccessibilityAction(old, it) }
    ids.clear()
    targetLabels[old]?.let { labels ->
      labels.values.removeAll { it.get() == null || it.get() === this }
      if (labels.isEmpty()) targetLabels.remove(old)
    }
    target = null
  }

  /** Call from the owner's attach and detach, so a detached row holds no bookkeeping. */
  fun attached(attached: Boolean) = if (attached) apply(force = true) else release()
}

/**
 * A NitroViewGroup that opens a menu on long press over any of its children, pressable or not.
 * The press its children were tracking is cancelled, so the row's click does not fire on release
 * and its ripple clears, as a long press on a list row does in Android's own apps.
 */
internal class LongPressGroup(context: Context) : NitroViewGroup(context) {
  private val strandedLayout = StrandedLayout(this)

  override fun requestLayout() {
    super.requestLayout()
    // The constructor runs before this property is set.
    @Suppress("SENSELESS_COMPARISON")
    if (strandedLayout != null) strandedLayout.requested()
  }

  /** Called with the touch point; returns whether a menu opened. */
  var onLongPress: ((x: Float, y: Float) -> Boolean)? = null
  private var consumed = false
  val accessibility = AccessibilityActions(this)

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    accessibility.attached(true)
  }

  override fun onDetachedFromWindow() {
    accessibility.attached(false)
    super.onDetachedFromWindow()
  }

  private val detector = GestureDetector(context, object : GestureDetector.SimpleOnGestureListener() {
    override fun onDown(event: MotionEvent) = true

    override fun onLongPress(event: MotionEvent) {
      if (onLongPress?.invoke(event.x, event.y) != true) return
      consumed = true
      cancelChildren(event)
      parent?.requestDisallowInterceptTouchEvent(true)
      performHapticFeedback(HapticFeedbackConstants.LONG_PRESS)
    }
  })

  private fun cancelChildren(event: MotionEvent) {
    val cancel = MotionEvent.obtain(event)
    cancel.action = MotionEvent.ACTION_CANCEL
    super.dispatchTouchEvent(cancel)
    cancel.recycle()
  }

  override fun dispatchTouchEvent(event: MotionEvent): Boolean {
    if (!isEnabled) return super.dispatchTouchEvent(event)
    if (event.actionMasked == MotionEvent.ACTION_DOWN) consumed = false
    detector.onTouchEvent(event)
    if (consumed) return true
    val handled = super.dispatchTouchEvent(event)
    // Keep the gesture when no child takes it, so a long press over plain text still opens the menu.
    return handled || (event.actionMasked == MotionEvent.ACTION_DOWN && isLongClickable)
  }

  override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
    super.onLayout(changed, l, t, r, b)
    accessibility.apply()
  }
}

/** Hosts its children and opens a Material menu at the finger on long press over them. */
class HybridControlContextMenu
private constructor(override val nativeState: ViewState, private val group: LongPressGroup) :
  HybridControlContextMenuSpec(), NativeView, ViewOperations by nativeState {
  override var menu: Array<ControlMenuAction> = emptyArray()
    set(value) {
      field = value
      group.isLongClickable = value.isNotEmpty()
      group.accessibility.actions = value.mapIndexed { index, action ->
        action.title to { onMenuSelect?.callSync(index.toDouble()); Unit }
      }.filterIndexed { index, _ -> value[index].disabled != true }
    }
  override var onMenuOpen: com.margelo.nitro.core.Callback<() -> Unit>? = null
  override var onMenuSelect: com.margelo.nitro.core.Callback<(index: Double) -> Unit>? = null

  init {
    nativeState.bind(this)
    group.onLongPress = { x, y ->
      if (menu.isEmpty()) false
      else {
        // The row keeps Material's pressed state layer while its menu is open, so it is clear
        // which row the menu is for. The pressed state itself ends when the finger lifts, so the
        // layer is a foreground held until the menu closes.
        val row = accessibilityTarget(group)
        val previous = row.foreground
        val layer = themeColor(currentMaterial(group), com.google.android.material.R.attr.colorOnSurface)
        row.foreground = android.graphics.drawable.ColorDrawable(
          android.graphics.Color.argb(26, android.graphics.Color.red(layer), android.graphics.Color.green(layer), android.graphics.Color.blue(layer)),
        )
        showActionMenu(group, menu, x, y, { onMenuOpen?.callSync() }, { row.foreground = previous }) {
          onMenuSelect?.callSync(it.toDouble())
        }
        true
      }
    }
  }

  companion object : HybridControlContextMenuSpec.Companion {
    override fun constructor(): HybridControlContextMenu {
      val group = LongPressGroup(AndroidHost.context)
      return HybridControlContextMenu(ViewState(group), group)
    }
  }
}

/**
 * A row that follows the finger sideways and runs the first action of the side it is swiped
 * toward, as Gmail and Messages do: the revealed side shows the action's colour with its icon
 * pinned to the edge, past half the row or on a fling the row slides off and the action runs, and
 * short of that it springs back.
 */
internal class SwipeRowGroup(context: Context) : NitroViewGroup(context) {
  private val strandedLayout = StrandedLayout(this)

  override fun requestLayout() {
    super.requestLayout()
    // The constructor runs before this property is set.
    @Suppress("SENSELESS_COMPARISON")
    if (strandedLayout != null) strandedLayout.requested()
  }

  class Side(val color: Int, val onColor: Int, val icon: Drawable?, val title: String, val destructive: Boolean)

  var leading: Side? = null
  var trailing: Side? = null
  /** Whether a finger is on the row or the row is still moving; props wait for it to settle. */
  val busy get() = locked == true || animator?.isRunning == true
  init { clipChildren = true }
  /** Called with `leading` or `trailing` when a swipe commits. */
  var onCommit: ((String) -> Unit)? = null
  val accessibility = AccessibilityActions(this)

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    accessibility.attached(true)
  }

  private val slop = ViewConfiguration.get(context).scaledTouchSlop
  private val minFling = ViewConfiguration.get(context).scaledMinimumFlingVelocity
  private var downX = 0f
  private var downY = 0f
  private var startOffset = 0f
  private var locked: Boolean? = null
  private var armed = false
  private var velocity: VelocityTracker? = null
  private var animator: ValueAnimator? = null
  private val background = Paint(Paint.ANTI_ALIAS_FLAG)
  private val label = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    typeface = android.graphics.Typeface.create("sans-serif-medium", android.graphics.Typeface.NORMAL)
  }
  /** A reset asked for while the row was busy, applied when it settles. */
  var pendingReset = false

  var offset = 0f
    private set(value) {
      field = value
      for (index in 0 until childCount) getChildAt(index).translationX = value
      invalidate()
    }

  private val rtl get() = layoutDirection == View.LAYOUT_DIRECTION_RTL

  /** The side revealed by moving the row by `dx`: moving toward the end reveals the leading side. */
  private fun sideOf(dx: Float): String = if ((dx > 0) != rtl) "leading" else "trailing"
  private fun side(name: String) = if (name == "leading") leading else trailing

  /** Whether a touch at `x` starts in the system back gesture's area at either screen edge. */
  private fun inGestureEdge(rawX: Float): Boolean {
    val insets = ViewCompat.getRootWindowInsets(this)?.getInsets(WindowInsetsCompat.Type.systemGestures()) ?: return false
    val screen = rootView.width
    return rawX < insets.left || rawX > screen - insets.right
  }

  fun reset() {
    if (busy) {
      pendingReset = true
      return
    }
    pendingReset = false
    armed = false
    offset = 0f
  }

  override fun onInterceptTouchEvent(event: MotionEvent): Boolean {
    track(event)
    when (event.actionMasked) {
      MotionEvent.ACTION_DOWN -> {
        downX = event.x
        downY = event.y
        locked = if (inGestureEdge(event.rawX)) false else null
        if (animator?.isRunning == true) {
          animator?.cancel()
          startOffset = offset
          locked = true
          return true
        }
        startOffset = offset
      }
      MotionEvent.ACTION_MOVE -> if (locked == null) {
        val dx = event.x - downX
        val dy = event.y - downY
        if (abs(dy) > slop && abs(dy) > abs(dx)) locked = false
        else if (abs(dx) > slop && abs(dx) > abs(dy) * 1.5f && (offset != 0f || side(sideOf(dx)) != null)) {
          locked = true
          downX = event.x
          startOffset = offset
          parent?.requestDisallowInterceptTouchEvent(true)
          return true
        }
      }
    }
    return locked == true
  }

  override fun onTouchEvent(event: MotionEvent): Boolean {
    track(event)
    when (event.actionMasked) {
      MotionEvent.ACTION_DOWN -> {
        downX = event.x
        downY = event.y
        startOffset = offset
        locked = if (inGestureEdge(event.rawX)) false else null
        return leading != null || trailing != null
      }
      MotionEvent.ACTION_MOVE -> {
        if (locked == null) {
          // No child took the touch, so the lock happens here.
          onInterceptTouchEvent(event)
          if (locked != true) return true
        }
        if (locked != true) return false
        drag(startOffset + event.x - downX)
      }
      MotionEvent.ACTION_UP -> {
        if (locked == true) release()
        locked = null
      }
      MotionEvent.ACTION_CANCEL -> {
        if (locked == true) settle(0f, null)
        locked = null
      }
    }
    return true
  }

  private fun track(event: MotionEvent) {
    if (event.actionMasked == MotionEvent.ACTION_DOWN) {
      velocity?.recycle()
      velocity = VelocityTracker.obtain()
    }
    velocity?.addMovement(event)
  }

  private fun drag(next: Float) {
    val name = sideOf(next)
    val allowed = next == 0f || side(name) != null
    offset = if (allowed) next else 0f
    val shouldArm = allowed && abs(offset) > width / 2f
    if (shouldArm != armed) {
      armed = shouldArm
      val feedback = if (Build.VERSION.SDK_INT >= 34) {
        if (shouldArm) HapticFeedbackConstants.GESTURE_THRESHOLD_ACTIVATE else HapticFeedbackConstants.GESTURE_THRESHOLD_DEACTIVATE
      } else HapticFeedbackConstants.CLOCK_TICK
      performHapticFeedback(feedback)
      invalidate()
    }
  }

  private fun release() {
    val tracker = velocity
    tracker?.computeCurrentVelocity(1000)
    val speed = tracker?.xVelocity ?: 0f
    val name = sideOf(offset)
    val fling = abs(speed) > max(minFling * 4f, 1000f) && (speed > 0) == (offset > 0) && abs(offset) > width / 5f
    if (offset != 0f && side(name) != null && (armed || fling)) settle(if (offset > 0) width.toFloat() else -width.toFloat(), name)
    else settle(0f, null)
  }

  private fun settle(target: Float, committing: String?) {
    animator?.cancel()
    animator = ValueAnimator.ofFloat(offset, target).apply {
      duration = 200
      interpolator = DecelerateInterpolator()
      addUpdateListener { offset = it.animatedValue as Float }
      addListener(object : android.animation.AnimatorListenerAdapter() {
        private var cancelled = false
        override fun onAnimationCancel(animation: android.animation.Animator) { cancelled = true }
        override fun onAnimationEnd(animation: android.animation.Animator) {
          if (cancelled || committing == null) {
            if (!cancelled) {
              armed = false
              if (pendingReset) reset()
            }
            return
          }
          onCommit?.invoke(committing)
          // A destructive action usually removes the row; one that does not, or a row the app keeps,
          // comes back.
          val delay = if (side(committing)?.destructive == true) 1200L else 150L
          postDelayed({ if (isAttachedToWindow && offset != 0f) settle(0f, null) }, delay)
        }
      })
      start()
    }
  }

  override fun dispatchDraw(canvas: Canvas) {
    if (offset != 0f) {
      val name = sideOf(offset)
      val side = side(name)
      if (side != null) {
        background.color = side.color
        val left = if (offset > 0) 0f else width + offset
        val right = if (offset > 0) offset else width.toFloat()
        canvas.drawRect(left, 0f, right, height.toFloat(), background)
        canvas.save()
        canvas.clipRect(left, 0f, right, height.toFloat())
        val inset = dp(24f)
        val icon = side.icon
        if (icon != null) {
          val size = dp(if (armed) 28f else 24f)
          val top = (height - size) / 2
          val start = if (offset > 0) inset else width - inset - size
          icon.setBounds(start, top, start + size, top + size)
          icon.setTint(side.onColor)
          icon.draw(canvas)
        } else {
          // Without an icon the title is pinned to the edge instead, in labelLarge.
          label.color = side.onColor
          label.textSize = 14f * resources.displayMetrics.scaledDensity * (if (armed) 1.1f else 1f)
          label.textAlign = if (offset > 0) Paint.Align.LEFT else Paint.Align.RIGHT
          val baseline = height / 2f - (label.descent() + label.ascent()) / 2f
          canvas.drawText(side.title, if (offset > 0) inset.toFloat() else (width - inset).toFloat(), baseline, label)
        }
        canvas.restore()
      }
    }
    super.dispatchDraw(canvas)
  }

  override fun onDetachedFromWindow() {
    accessibility.attached(false)
    super.onDetachedFromWindow()
    animator?.cancel()
    locked = null
    reset()
  }

  override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
    super.onLayout(changed, l, t, r, b)
    for (index in 0 until childCount) getChildAt(index).translationX = offset
    accessibility.apply()
  }
}

/** Swipe actions on a row: the first action of each side runs on a swipe; all are accessibility actions. */
class HybridControlSwipeActions
private constructor(override val nativeState: ViewState, private val group: SwipeRowGroup) :
  HybridControlSwipeActionsSpec(), NativeView, ViewOperations by nativeState {
  private var needsUpdate = true
  // Rows re-render with new arrays of the same actions; only a real change rebuilds them.
  override var leading: Array<ControlSwipeAction> = emptyArray()
    set(value) { if (!value.contentEquals(field)) needsUpdate = true; field = value }
  override var trailing: Array<ControlSwipeAction> = emptyArray()
    set(value) { if (!value.contentEquals(field)) needsUpdate = true; field = value }
  /** Android has one swipe, which runs the action past half the row, so this is iOS's alone. */
  override var fullSwipe: Boolean = true
  override var tintColor: Double = -1.0
    set(value) { if (value != field) needsUpdate = true; field = value }
  override var onAction: com.margelo.nitro.core.Callback<(edge: String, index: Double) -> Unit>? = null

  init {
    nativeState.bind(this)
    group.onCommit = { edge -> onAction?.callSync(edge, 0.0) }
    onSchemeChange(group) {
      needsUpdate = true
      afterUpdate()
    }
  }

  override fun afterUpdate() {
    nativeState.afterUpdate()
    if (!needsUpdate) return
    needsUpdate = false
    group.leading = sideOf(leading.firstOrNull())
    group.trailing = sideOf(trailing.firstOrNull())
    group.reset()
    val all = leading.mapIndexed { index, action -> action.title to { onAction?.callSync("leading", index.toDouble()); Unit } } +
      trailing.mapIndexed { index, action -> action.title to { onAction?.callSync("trailing", index.toDouble()); Unit } }
    group.accessibility.actions = all
  }

  private fun sideOf(action: ControlSwipeAction?): SwipeRowGroup.Side? {
    action ?: return null
    val context = currentMaterial(group)
    fun color(id: Int) = themeColor(context, id)
    val destructive = action.destructive == true
    val custom = themeTint(action.color)
    val (background, foreground) = when {
      // Black or white over a custom colour, whichever reads better, so a yellow flag stays legible.
      custom != null -> custom to (if (androidx.core.graphics.ColorUtils.calculateLuminance(custom) > 0.5) android.graphics.Color.BLACK else android.graphics.Color.WHITE)
      // Gmail's delete: the error colour with its on-colour glyph, in both schemes.
      destructive -> color(androidx.appcompat.R.attr.colorError) to
        color(com.google.android.material.R.attr.colorOnError)
      else -> color(com.google.android.material.R.attr.colorSecondaryContainer) to
        color(com.google.android.material.R.attr.colorOnSecondaryContainer)
    }
    val icon = action.icon?.let { drawableId(group.context, it) }?.takeIf { it != 0 }?.let { group.context.getDrawable(it)?.mutate() }
    return SwipeRowGroup.Side(background, foreground, icon, action.title, destructive)
  }

  companion object : HybridControlSwipeActionsSpec.Companion {
    override fun constructor(): HybridControlSwipeActions {
      val group = SwipeRowGroup(AndroidHost.context)
      return HybridControlSwipeActions(ViewState(group), group)
    }
  }
}

/**
 * Material's pull-to-refresh over the scroll view inside it: pulling down at the top draws the
 * indicator, a circle in surfaceContainerHigh with a primary arc, that follows the finger, and
 * releasing past the threshold refreshes and keeps it spinning until `refreshing` turns false.
 */
internal class RefreshGroup(context: Context) : NitroViewGroup(context) {
  private val strandedLayout = StrandedLayout(this)

  override fun requestLayout() {
    super.requestLayout()
    // The constructor runs before this property is set.
    @Suppress("SENSELESS_COMPARISON")
    if (strandedLayout != null) strandedLayout.requested()
  }

  var onRefresh: (() -> Unit)? = null
  private val slop = ViewConfiguration.get(context).scaledTouchSlop
  private val spinner = androidx.swiperefreshlayout.widget.CircularProgressDrawable(context).apply {
    setStyle(androidx.swiperefreshlayout.widget.CircularProgressDrawable.DEFAULT)
    callback = this@RefreshGroup
  }
  private val circle = Paint(Paint.ANTI_ALIAS_FLAG)
  private var downY = 0f
  private var pulling = false
  private var pull = 0f
  private var settleAnimator: ValueAnimator? = null
  var tint: Int? = null

  var refreshing = false
    set(value) {
      if (field == value) return
      field = value
      if (value) {
        spinner.start()
        animatePull(threshold)
      } else {
        animatePull(0f) { spinner.stop() }
      }
    }

  private val threshold get() = dp(80f).toFloat()
  private val diameter get() = dp(40f).toFloat()

  init { setWillNotDraw(false) }

  override fun verifyDrawable(who: Drawable): Boolean = who === spinner || super.verifyDrawable(who)

  private fun scrollChild(): View? {
    val queue = ArrayDeque<View>()
    for (index in 0 until childCount) queue.add(getChildAt(index))
    while (queue.isNotEmpty()) {
      val view = queue.removeFirst()
      if (view is android.widget.ScrollView) return view
      if (view is ViewGroup) for (index in 0 until view.childCount) queue.add(view.getChildAt(index))
    }
    return null
  }

  private fun atTop() = scrollChild()?.canScrollVertically(-1) != true

  override fun onInterceptTouchEvent(event: MotionEvent): Boolean {
    if (refreshing || onRefresh == null) return false
    when (event.actionMasked) {
      MotionEvent.ACTION_DOWN -> {
        downY = event.y
        pulling = false
      }
      MotionEvent.ACTION_MOVE -> if (!pulling && event.y - downY > slop && atTop()) {
        pulling = true
        downY = event.y
        parent?.requestDisallowInterceptTouchEvent(true)
      }
    }
    return pulling
  }

  override fun onTouchEvent(event: MotionEvent): Boolean {
    if (!pulling) return super.onTouchEvent(event)
    when (event.actionMasked) {
      MotionEvent.ACTION_MOVE -> {
        // The indicator follows the finger with resistance, as SwipeRefreshLayout's does.
        val distance = max(event.y - downY, 0f) * 0.5f
        pull = min(distance, threshold * 1.5f)
        spinner.setStartEndTrim(0f, min(0.8f, pull / threshold * 0.8f))
        spinner.setArrowEnabled(true)
        spinner.arrowScale = min(1f, pull / threshold)
        spinner.progressRotation = pull / threshold * 0.5f
        invalidate()
      }
      MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
        pulling = false
        spinner.setArrowEnabled(false)
        if (event.actionMasked == MotionEvent.ACTION_UP && pull >= threshold) {
          performHapticFeedback(HapticFeedbackConstants.CONFIRM.takeIf { Build.VERSION.SDK_INT >= 30 } ?: HapticFeedbackConstants.VIRTUAL_KEY)
          refreshing = true
          onRefresh?.invoke()
        } else animatePull(0f)
      }
    }
    return true
  }

  private fun animatePull(target: Float, end: (() -> Unit)? = null) {
    settleAnimator?.cancel()
    settleAnimator = ValueAnimator.ofFloat(pull, target).apply {
      duration = 200
      interpolator = DecelerateInterpolator()
      addUpdateListener {
        pull = it.animatedValue as Float
        invalidate()
      }
      addListener(object : android.animation.AnimatorListenerAdapter() {
        override fun onAnimationEnd(animation: android.animation.Animator) { end?.invoke() }
      })
      start()
    }
  }

  override fun dispatchDraw(canvas: Canvas) {
    super.dispatchDraw(canvas)
    if (pull <= 0f) return
    val context = currentMaterial(this)
    circle.color = themeColor(context, com.google.android.material.R.attr.colorSurfaceContainerHigh)
    circle.setShadowLayer(dp(3f).toFloat(), 0f, dp(1f).toFloat(), 0x40000000)
    spinner.setColorSchemeColors(tint ?: themeColor(context, androidx.appcompat.R.attr.colorPrimary))
    val radius = diameter / 2
    val cx = width / 2f
    // Below the scroll view's own top inset, such as the space under a top app bar.
    val cy = (scrollChild()?.paddingTop ?: 0) + pull - radius + dp(8f)
    canvas.drawCircle(cx, cy, radius, circle)
    val inset = dp(10f)
    spinner.setBounds((cx - radius + inset).toInt(), (cy - radius + inset).toInt(), (cx + radius - inset).toInt(), (cy + radius - inset).toInt())
    spinner.strokeWidth = dp(3f).toFloat()
    spinner.draw(canvas)
  }
}

/** Pull-to-refresh for the scroll view inside it. */
class HybridControlRefresh
private constructor(override val nativeState: ViewState, private val group: RefreshGroup) :
  HybridControlRefreshSpec(), NativeView, ViewOperations by nativeState {
  override var refreshing: Boolean = false
    set(value) { field = value; group.refreshing = value }
  override var tintColor: Double = -1.0
    set(value) { field = value; group.tint = themeTint(value) }
  override var onRefresh: com.margelo.nitro.core.Callback<() -> Unit>? = null
    set(value) { field = value; group.onRefresh = value?.let { callback -> { callback.callSync() } } }

  init { nativeState.bind(this) }

  companion object : HybridControlRefreshSpec.Companion {
    override fun constructor(): HybridControlRefresh {
      val group = RefreshGroup(AndroidHost.context)
      return HybridControlRefresh(ViewState(group), group)
    }
  }
}

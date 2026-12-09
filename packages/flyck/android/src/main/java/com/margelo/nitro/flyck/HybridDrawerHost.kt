package com.margelo.nitro.flyck

import android.annotation.SuppressLint
import android.content.Context
import android.content.res.ColorStateList
import android.graphics.Color
import android.util.TypedValue
import android.view.Menu
import android.view.SubMenu
import android.view.View
import android.view.ViewGroup
import android.widget.TextView
import androidx.activity.BackEventCompat
import androidx.activity.OnBackPressedCallback
import androidx.core.view.GravityCompat
import androidx.core.view.MenuItemCompat
import androidx.core.view.ViewCompat
import androidx.drawerlayout.widget.DrawerLayout
import com.google.android.material.color.MaterialColors
import com.google.android.material.navigation.NavigationView
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callSync
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.HybridViewControllerSpec
import com.margelo.nitro.renderer.HybridViewSpec
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.NitroViewGroup
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState
import kotlin.math.roundToInt

// A drawer for a flyck `navigator: "drawer"` layout: a Material NavigationView in a
// DrawerLayout. It is modal (edge swipe, scrim, predictive back) below Material's expanded
// width, and a standard drawer beside the content from it: there the NavigationView leaves the
// DrawerLayout, whose open drawer would take every touch on the content. The routed content
// keeps its Yoga frames, and React moves it aside by the drawer's width while it is docked.

/** Lays its children out at their Yoga frames, which are relative to the drawer host. */
private class YogaSlot(context: Context) : ViewGroup(context) {
  override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
    setMeasuredDimension(MeasureSpec.getSize(widthMeasureSpec), MeasureSpec.getSize(heightMeasureSpec))
    for (index in 0 until childCount) {
      val child = getChildAt(index)
      val state = child.tag as? ViewState ?: continue
      val width = (state.layoutFrame.width * state.density).roundToInt().coerceAtLeast(0)
      val height = (state.layoutFrame.height * state.density).roundToInt().coerceAtLeast(0)
      child.measure(
        MeasureSpec.makeMeasureSpec(width, MeasureSpec.EXACTLY),
        MeasureSpec.makeMeasureSpec(height, MeasureSpec.EXACTLY),
      )
    }
  }

  override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
    for (index in 0 until childCount) {
      val child = getChildAt(index)
      val state = child.tag as? ViewState ?: continue
      val x = (state.layoutFrame.x * state.density).roundToInt()
      val y = (state.layoutFrame.y * state.density).roundToInt()
      child.layout(x, y, x + child.measuredWidth, y + child.measuredHeight)
    }
  }
}

/** The host: a DrawerLayout filling it, and the NavigationView beside it while docked. */
class DrawerHostView(context: Context) : NitroViewGroup(context) {
  val drawer = DrawerLayout(context)
  internal val slot: ViewGroup = YogaSlot(context)
  val navigation = NavigationView(context)
  var onWidthChanged: (() -> Unit)? = null
  var docked = false
    private set
  var drawerWidthPixels = 0

  init {
    drawer.addView(slot, DrawerLayout.LayoutParams(MATCH, MATCH))
    addView(drawer)
    // The host sits below the screen's top app bar, so the panel takes no system bar insets.
    ViewCompat.setOnApplyWindowInsetsListener(navigation) { _, insets -> insets }
    navigation.fitsSystemWindows = false
    dock(false)
  }

  fun dock(next: Boolean) {
    if (navigation.parent != null && next == docked) return
    (navigation.parent as? ViewGroup)?.removeView(navigation)
    docked = next
    if (next) {
      addView(navigation, LayoutParams(drawerWidthPixels, MATCH))
    } else {
      drawer.addView(
        navigation,
        DrawerLayout.LayoutParams(drawerWidthPixels, MATCH).apply { gravity = GravityCompat.START },
      )
    }
    requestLayout()
  }

  fun applyWidth(pixels: Int) {
    if (pixels == drawerWidthPixels) return
    drawerWidthPixels = pixels
    navigation.layoutParams = navigation.layoutParams?.apply { width = pixels }
    requestLayout()
  }

  override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
    val state = tag as? ViewState
    val density = resources.displayMetrics.density
    val width =
      if (MeasureSpec.getMode(widthMeasureSpec) == MeasureSpec.UNSPECIFIED)
        ((state?.layoutFrame?.width ?: 0.0) * density).roundToInt()
      else MeasureSpec.getSize(widthMeasureSpec)
    val height =
      if (MeasureSpec.getMode(heightMeasureSpec) == MeasureSpec.UNSPECIFIED)
        ((state?.layoutFrame?.height ?: 0.0) * density).roundToInt()
      else MeasureSpec.getSize(heightMeasureSpec)
    setMeasuredDimension(width, height)
    drawer.measure(MeasureSpec.makeMeasureSpec(width, MeasureSpec.EXACTLY), MeasureSpec.makeMeasureSpec(height, MeasureSpec.EXACTLY))
    if (docked) {
      navigation.measure(
        MeasureSpec.makeMeasureSpec(drawerWidthPixels, MeasureSpec.EXACTLY),
        MeasureSpec.makeMeasureSpec(height, MeasureSpec.EXACTLY),
      )
    }
  }

  override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
    val width = r - l
    drawer.layout(0, 0, width, b - t)
    if (docked) {
      val rtl = layoutDirection == View.LAYOUT_DIRECTION_RTL
      val left = if (rtl) width - drawerWidthPixels else 0
      navigation.layout(left, 0, left + drawerWidthPixels, b - t)
    }
  }

  override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
    super.onSizeChanged(w, h, oldw, oldh)
    if (w != oldw) post { onWidthChanged?.invoke() }
  }

  private companion object {
    const val MATCH = ViewGroup.LayoutParams.MATCH_PARENT
  }
}

class HybridDrawerHost
private constructor(override val nativeState: ViewState, private val host: DrawerHostView) :
  HybridDrawerHostSpec(), NativeView, ViewOperations by nativeState {

  private var needsUpdate = true
  private var permanent = false
  private var dockedHidden = false
  private var modalOpen = false
  private var reportedDocked = false
  private var reportedRightToLeft = false
  private val back =
    object : OnBackPressedCallback(false) {
      override fun handleOnBackStarted(backEvent: BackEventCompat) = host.navigation.startBackProgress(backEvent)

      override fun handleOnBackProgressed(backEvent: BackEventCompat) = host.navigation.updateBackProgress(backEvent)

      override fun handleOnBackCancelled() = host.navigation.cancelBackProgress()

      override fun handleOnBackPressed() = host.navigation.handleBackInvoked()
    }

  init {
    nativeState.bind(this)
    host.onWidthChanged = { updateMode() }
    host.drawer.addDrawerListener(
      object : DrawerLayout.SimpleDrawerListener() {
        override fun onDrawerOpened(drawerView: View) = setModalOpen(true)

        override fun onDrawerClosed(drawerView: View) = setModalOpen(false)
      }
    )
    host.navigation.setNavigationItemSelectedListener { menuItem ->
      val item = items.getOrNull(menuItem.itemId - 1) ?: return@setNavigationItemSelectedListener false
      selectedId = item.id
      onSelect?.callSync(item.id)
      if (!permanent) host.drawer.closeDrawer(GravityCompat.START)
      true
    }
  }

  override var sections: Array<String> = emptyArray()
    set(next) { field = next; needsUpdate = true }
  override var items: Array<DrawerHostItem> = emptyArray()
    set(next) { field = next; needsUpdate = true }
  override var selectedId: String = ""
    set(next) { field = next; showSelection() }
  override var title: String = ""
    set(next) { field = next; needsUpdate = true }
  override var drawerType: DrawerHostType = DrawerHostType.AUTOMATIC
    set(next) { field = next; needsUpdate = true }
  override var drawerWidth: Double = 300.0
    set(next) { field = next; needsUpdate = true }
  override var swipeEnabled: Boolean = true
    set(next) { field = next; needsUpdate = true }
  override var tintColor: Double = -1.0
    set(next) { field = next; needsUpdate = true }
  override var onSelect: Callback<(id: String) -> Unit>? = null
  override var onOpenChange: Callback<(open: Boolean) -> Unit>? = null
  override var onContentInsetChange: Callback<(left: Double, right: Double) -> Unit>? = null

  override val isOpen: Boolean
    get() = if (permanent) !dockedHidden else modalOpen

  override fun attachTo(parent: HybridViewControllerSpec) {}

  override fun removeFromParent() {
    back.remove()
  }

  // The routed content goes into the DrawerLayout's content slot, at its Yoga frame.
  override fun appendChild(child: HybridViewSpec) {
    val state = (child as NativeView).nativeState
    (state.view.parent as? ViewGroup)?.removeView(state.view)
    host.slot.addView(state.view)
    state.parentReference = this
  }

  override fun insertBefore(child: HybridViewSpec, beforeChild: HybridViewSpec) {
    if (child === beforeChild) return
    val state = (child as NativeView).nativeState
    val before = (beforeChild as NativeView).nativeState
    (state.view.parent as? ViewGroup)?.removeView(state.view)
    host.slot.addView(state.view, host.slot.indexOfChild(before.view).coerceAtLeast(0))
    state.parentReference = this
  }

  override fun removeChild(child: HybridViewSpec) {
    val state = (child as NativeView).nativeState
    host.slot.removeView(state.view)
    state.parentReference = null
  }

  override fun afterUpdate() {
    nativeState.afterUpdate()
    if (!needsUpdate) return
    needsUpdate = false
    val density = host.resources.displayMetrics.density
    host.applyWidth((drawerWidth * density).roundToInt())
    buildMenu()
    applyTint()
    host.drawer.setDrawerTitle(GravityCompat.START, title.ifEmpty { null })
    updateMode()
  }

  override fun open(animated: Boolean) {
    if (permanent) {
      dockedHidden = false
      updateMode()
      onOpenChange?.callSync(true)
    } else {
      host.drawer.openDrawer(GravityCompat.START, animated)
    }
  }

  override fun close(animated: Boolean) {
    if (permanent) {
      dockedHidden = true
      updateMode()
      onOpenChange?.callSync(false)
    } else {
      host.drawer.closeDrawer(GravityCompat.START, animated)
    }
  }

  private fun updateMode() {
    val density = host.resources.displayMetrics.density
    val width = host.width / density
    if (width <= 0f) return
    val next =
      when (drawerType) {
        DrawerHostType.PERMANENT -> true
        DrawerHostType.MODAL -> false
        // Material's expanded window width.
        DrawerHostType.AUTOMATIC -> width >= 840f
      }
    if (next != permanent) {
      permanent = next
      if (permanent) host.drawer.closeDrawer(GravityCompat.START, false)
    }
    val docked = permanent && !dockedHidden
    host.dock(docked)
    host.drawer.setDrawerLockMode(
      when {
        permanent -> DrawerLayout.LOCK_MODE_LOCKED_CLOSED
        swipeEnabled -> DrawerLayout.LOCK_MODE_UNLOCKED
        else -> DrawerLayout.LOCK_MODE_LOCKED_CLOSED
      },
      GravityCompat.START,
    )
    val rtl = host.layoutDirection == View.LAYOUT_DIRECTION_RTL
    if (docked != reportedDocked || rtl != reportedRightToLeft) {
      reportedDocked = docked
      reportedRightToLeft = rtl
      val inset = if (docked) drawerWidth else 0.0
      onContentInsetChange?.callSync(if (rtl) 0.0 else inset, if (rtl) inset else 0.0)
    }
  }

  private fun setModalOpen(open: Boolean) {
    if (open == modalOpen) return
    modalOpen = open
    // Re-added on each open so it runs before the stacks' own callbacks.
    back.remove()
    if (open) AndroidHost.activity.onBackPressedDispatcher.addCallback(back)
    back.isEnabled = open
    onOpenChange?.callSync(open)
  }

  @SuppressLint("RestrictedApi")
  private fun buildMenu() {
    val navigation = host.navigation
    val menu = navigation.menu
    menu.clear()
    if (navigation.headerCount > 0) navigation.removeHeaderView(navigation.getHeaderView(0))
    if (title.isNotEmpty()) navigation.addHeaderView(headerView(title))
    val submenus = HashMap<Int, SubMenu>()
    items.forEachIndexed { index, item ->
      val section = item.section.toInt()
      val sectionTitle = sections.getOrNull(section).orEmpty()
      val target: Menu =
        if (sectionTitle.isEmpty()) menu
        else submenus.getOrPut(section) { menu.addSubMenu(section + 1, Menu.NONE, section * 1000, sectionTitle) }
      val menuItem = target.add(section + 1, index + 1, section * 1000 + index, item.title)
      menuItem.isCheckable = true
      val icon = item.androidIcon.orEmpty()
      if (icon.isNotEmpty()) {
        val id = navigation.resources.getIdentifier(icon, "drawable", navigation.context.packageName)
        if (id != 0) menuItem.setIcon(id)
      }
      if (item.badge.isNotEmpty()) menuItem.actionView = badgeView(item.badge)
      val label = item.accessibilityLabel.ifEmpty { if (item.badge.isEmpty()) item.title else "${item.title}, ${item.badge}" }
      MenuItemCompat.setContentDescription(menuItem, label)
    }
    showSelection()
  }

  private fun showSelection() {
    val index = items.indexOfFirst { it.id == selectedId }
    val menu = host.navigation.menu
    if (index >= 0) {
      host.navigation.setCheckedItem(index + 1)
    } else {
      host.navigation.checkedItem?.isChecked = false
      for (position in 0 until menu.size()) menu.getItem(position).isChecked = false
    }
  }

  private fun applyTint() {
    if (tintColor < 0) return
    val tint = argb(tintColor)
    val navigation = host.navigation
    val idle = MaterialColors.getColor(navigation, com.google.android.material.R.attr.colorOnSurfaceVariant)
    val checked = intArrayOf(android.R.attr.state_checked)
    val states = ColorStateList(arrayOf(checked, intArrayOf()), intArrayOf(tint, idle))
    navigation.itemIconTintList = states
    navigation.itemTextColor = states
    navigation.itemShapeFillColor =
      ColorStateList(arrayOf(checked, intArrayOf()), intArrayOf((tint and 0x00ffffff) or 0x2e000000, Color.TRANSPARENT))
  }

  private fun headerView(text: String) =
    TextView(host.context).apply {
      this.text = text
      val density = resources.displayMetrics.density
      setTextAppearance(com.google.android.material.R.style.TextAppearance_Material3_TitleSmall)
      setTextColor(MaterialColors.getColor(host.navigation, com.google.android.material.R.attr.colorOnSurfaceVariant))
      setPadding((28 * density).toInt(), (20 * density).toInt(), (16 * density).toInt(), (12 * density).toInt())
      ViewCompat.setAccessibilityHeading(this, true)
    }

  private fun badgeView(text: String) =
    TextView(host.context).apply {
      this.text = text
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
      setTextAppearance(com.google.android.material.R.style.TextAppearance_Material3_LabelLarge)
      setTextColor(MaterialColors.getColor(host.navigation, com.google.android.material.R.attr.colorOnSurfaceVariant))
      importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
    }

  private fun argb(rgba: Double): Int {
    val value = rgba.toLong()
    return (((value and 0xff) shl 24) or (value ushr 8)).toInt()
  }

  companion object : HybridDrawerHostSpec.Companion {
    override fun constructor(): HybridDrawerHost =
      DrawerHostView(AndroidHost.context).let { HybridDrawerHost(ViewState(it), it) }
  }
}

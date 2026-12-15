package com.margelo.nitro.flyck_ui

import android.content.res.ColorStateList
import android.view.Menu
import android.view.View
import com.google.android.material.bottomnavigation.BottomNavigationView
import com.google.android.material.navigation.NavigationBarView
import com.google.android.material.navigation.NavigationView
import com.google.android.material.navigationrail.NavigationRailView
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callSync
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState

/**
 * The navigation chrome of an adaptive layout: a Material navigation rail, a navigation list for
 * the sidebar, or a bottom navigation bar in compact windows. The selection is controlled: a tap
 * reports the destination's key and the view keeps showing `selectedKey` until JavaScript moves it.
 */
class HybridAdaptiveNavigation private constructor(private val hosted: HostedContent) :
  HybridAdaptiveNavigationSpec(), NativeView, ViewOperations by hosted.state {
  override val nativeState: ViewState = hosted.state

  // The view drawn now and the presentation it was built for; rebuilt when either changes.
  private var shown: View? = null
  private var shownAs: NavigationPresentation? = null
  // Set while native code moves the checked item, so only the user's taps reach `onSelect`.
  private var applying = false
  private var menuChanged = true

  init {
    nativeState.bind(this)
    onSchemeChange(hosted.container) {
      // Material navigation views resolve their colours when they are built.
      shownAs = null
      needsUpdate = true
      applyProps()
    }
  }

  private var needsUpdate = true
  override var presentation: NavigationPresentation = NavigationPresentation.SIDEBAR
    set(value) { field = value; needsUpdate = true }
  override var destinations: Array<NavigationDestination> = emptyArray()
    set(value) { field = value; needsUpdate = true; menuChanged = true }
  override var selectedKey: String = ""
    set(value) { field = value; needsUpdate = true }
  override var title: String = ""
    set(value) { field = value; needsUpdate = true }
  override var tintColor: Double = -1.0
    set(value) { field = value; needsUpdate = true }
  override var onSelect: Callback<(key: String) -> Unit>? = null

  override fun afterUpdate() {
    nativeState.afterUpdate()
    applyProps()
  }

  private fun applyProps() {
    if (!needsUpdate) return
    needsUpdate = false
    applying = true
    try {
      if (shownAs != presentation || shown == null) build()
      when (val view = shown) {
        is NavigationBarView -> fill(view.menu, view.maxItemCount)
        is NavigationView -> {
          fill(view.menu, Int.MAX_VALUE)
          view.getHeaderView(0)?.let { (it as? android.widget.TextView)?.text = title }
        }
      }
      showSelection()
      themeTint(tintColor)?.let { tint ->
        // The checked item takes the app's accent; the others keep Material's own colour.
        fun accent(base: ColorStateList?) = ColorStateList(
          arrayOf(intArrayOf(android.R.attr.state_checked), intArrayOf()),
          intArrayOf(tint, base?.defaultColor ?: tint),
        )
        when (val view = shown) {
          is NavigationBarView -> view.itemIconTintList = accent(view.itemIconTintList)
          is NavigationView -> view.itemIconTintList = accent(view.itemIconTintList)
          else -> Unit
        }
      }
      hosted.invalidate()
    } finally {
      applying = false
    }
  }

  private fun build() {
    val context = currentMaterial(hosted.container)
    val view: View = when (presentation) {
      NavigationPresentation.RAIL -> NavigationRailView(context)
      NavigationPresentation.BAR -> BottomNavigationView(context)
      NavigationPresentation.SIDEBAR -> NavigationView(context).also { list ->
        val header = android.widget.TextView(context).apply {
          setTextAppearance(com.google.android.material.R.style.TextAppearance_Material3_TitleMedium)
          val pad = (16 * resources.displayMetrics.density).toInt()
          setPadding(pad * 2, pad * 2, pad, pad)
        }
        list.addHeaderView(header)
      }
    }
    when (view) {
      is NavigationBarView -> {
        view.labelVisibilityMode = NavigationBarView.LABEL_VISIBILITY_LABELED
        // Returning false keeps the item unchecked: the selection is JavaScript's.
        view.setOnItemSelectedListener { item -> select(item.itemId); false }
        view.setOnItemReselectedListener { }
      }
      is NavigationView -> view.setNavigationItemSelectedListener { item -> select(item.itemId); false }
    }
    menuChanged = true
    shown = view
    shownAs = presentation
    hosted.host(view, remeasureAfterLayout = false)
  }

  /** Rebuilds `menu` when the destinations differ from it; item ids are destination indexes. */
  private fun fill(menu: Menu, limit: Int) {
    val visible = destinations.take(limit)
    if (menuChanged) {
      menuChanged = false
      menu.clear()
      visible.forEachIndexed { index, destination ->
        val item = menu.add(Menu.NONE, index, index, destination.title)
        item.isCheckable = true
        item.isEnabled = destination.disabled != true
        destination.icon?.let { drawableId(hosted.container.context, it) }?.takeIf { it != 0 }?.let(item::setIcon)
      }
      menu.setGroupCheckable(Menu.NONE, true, true)
    }
    val bar = shown as? NavigationBarView ?: return
    visible.forEachIndexed { index, destination ->
      val badge = destination.badge.orEmpty()
      if (badge.isEmpty()) bar.removeBadge(index)
      else bar.getOrCreateBadge(index).apply {
        val number = badge.toIntOrNull()
        if (number != null) { clearText(); this.number = number } else { clearNumber(); text = badge }
      }
    }
  }

  private fun showSelection() {
    val index = destinations.indexOfFirst { it.key == selectedKey }
    when (val view = shown) {
      is NavigationBarView -> {
        if (index in 0 until view.menu.size()) view.menu.getItem(index).isChecked = true
        else for (i in 0 until view.menu.size()) view.menu.getItem(i).isChecked = false
      }
      is NavigationView -> {
        if (index in 0 until view.menu.size()) view.setCheckedItem(index)
        else for (i in 0 until view.menu.size()) view.menu.getItem(i).isChecked = false
      }
    }
  }

  private fun select(index: Int) {
    if (applying) return
    val destination = destinations.getOrNull(index) ?: return
    if (destination.disabled == true || destination.key == selectedKey) return
    onSelect?.callSync(destination.key)
  }

  companion object : HybridAdaptiveNavigationSpec.Companion {
    override fun constructor(): HybridAdaptiveNavigation = HybridAdaptiveNavigation(HostedContent())
  }
}

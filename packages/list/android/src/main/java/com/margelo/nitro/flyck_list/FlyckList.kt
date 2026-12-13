package com.margelo.nitro.flyck_list

import android.content.ComponentCallbacks2
import android.content.Context
import android.content.res.Configuration
import android.graphics.Color
import android.hardware.display.DisplayManager
import android.view.Display
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import androidx.recyclerview.widget.DefaultItemAnimator
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.RuntimeResources
import com.margelo.nitro.core.callOnUI
import com.margelo.nitro.core.callSync
import com.margelo.nitro.core.createMainHandler
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.Frame
import com.margelo.nitro.renderer.HybridViewSpec
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.NitroViewGroup
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState
import kotlin.math.roundToInt

// flyck's list: a temporary replacement for NitroUI's Android ListView (nitro-ui-renderer 0.6.0)
// with the same API, driven by NitroUI's JavaScript List. RecyclerView already lays out real
// views (no size estimates) and LinearLayoutManager already keeps its first child in place when
// rows are inserted or removed above it. What this adds, marked [1], [3] and [4]:
//
// [1] Exact scroll offsets. When every item declares its scroll-axis size, the offset reported to
//     onScroll is the sum of the sizes above, not an average-based estimate.
// [3] Finger first. An anchor requested while a finger drags the list is dropped, and rows still
//     sliding to follow an arrival stop where they are when a finger lands.
// [4] No fade for rows added while the list follows an anchor (see the animator below).
// [5] No cross-fade for a changed row: it rebinds in place, as on iOS.
// [6] Momentum through a late page: a fling that hits the loaded top edge before the next page
//     arrives flings on with the speed it had once the page is in (see applyRows), as on iOS.
// [7] Rows rebind only when their content changes, not when their index does.
// [10] Long animated scrolls jump to one screen short of the target and animate the rest.
// [8] Sticky rows (section headers): the current one is rendered into an overlay cell above the
//     list and pushed out by the next, on the UI thread with no JavaScript per frame.
// [14] Cells dropped by the recycling pool release their React content (see Pool).
// [15] A bind that would show the item the cell already shows, at the same size, skips JavaScript.
// [17] Under memory pressure (onTrimMemory) the list releases rows bound ahead and its spare cells,
//     their React content included, and tells JavaScript; the frame scheduler scales render-ahead.
//
// Remove it once NitroUI ships these (see docs/upstream/nitro-ui-list.md).

/** The Nitro view JavaScript renders a row into: a portal root owned by one recycled cell. */
class HybridFlyckListCellView(override val nativeState: ViewState) :
  HybridFlyckListCellViewSpec(), NativeView, ViewOperations by nativeState {
  init {
    nativeState.bind(this)
  }

  companion object : HybridFlyckListCellViewSpec.Companion
}

class HybridFlyckListView private constructor(
  private val shell: Shell,
  override val nativeState: ViewState,
) : HybridFlyckListViewSpec(), NativeView, ViewOperations by nativeState, AutoCloseable {
  private val recycler = RecyclerView(shell.context)
  private val layout = LinearLayoutManager(shell.context)
  private val horizontal get() = layout.orientation == RecyclerView.HORIZONTAL
  private val adapter = Adapter()
  /** [14] Cells the pool dropped, released in JavaScript after the current layout. */
  private val dropped = ArrayList<Holder>()
  private val releaseDropped = Runnable { releaseDropped() }
  /**
   * [15] Bumped whenever rows are removed: JavaScript may then have forgotten a removed row's
   * content, so a cell bound before cannot skip its next bind even if the same row comes back.
   */
  private var bindEpoch = 0L
  /**
   * [4] Rows added while the list follows its anchor (a chat pinned to its newest message) appear
   * at full opacity. DefaultItemAnimator fades an added row in from alpha 0, and its runner starts
   * a frame or more after the anchor scroll has already brought the row on screen, so with
   * frequent arrivals the newest row was shown invisible or half faded most of the time.
   */
  private val animator = object : DefaultItemAnimator() {
    override fun animateAdd(holder: RecyclerView.ViewHolder): Boolean {
      if (anchorPosition == RecyclerView.NO_POSITION) return super.animateAdd(holder)
      holder.itemView.alpha = 1f
      dispatchAddFinished(holder)
      return false
    }
  }.apply {
    // [5] A changed row rebinds in place. DefaultItemAnimator would cross-fade a second copy of it
    // over the first, so a chat row that changes as a message arrives (its ticks, its group tail)
    // flashed twice: both copies half transparent, overlapping while the list scrolled. Loading a
    // page of older rows changes every row's index, so it flashed the whole screen while scrolling up.
    supportsChangeAnimations = false
  }
  private val handler = createMainHandler()
  private val flush = Runnable { applyPending() }

  private var rows = emptyList<Row>()
  private var renderer: Callback<(Double, HybridViewSpec, String, Double) -> Unit>? = null
  private var pending: Pending? = null
  private var completion: Callback<() -> Unit>? = null
  private var generation = 0L
  private var clearRequested = false
  private var scheduled = false
  private var applying = false
  private var closed = false
  private var nextCellId = 0
  private var nextStableId = 0L
  private val viewTypes = mutableMapOf<String, Int>()

  private var anchorId: String? = null
  private var anchorAlignment = 0.0
  private var anchorPosition = RecyclerView.NO_POSITION
  private var simulatedTouch = false

  private var padding: FlyckListInsets? = null
  private var paddingDensity: Float? = null
  private var appliedFrame: Frame? = null
  private var crossAxisSize = 0.0
  private var refresh: SwipeRefreshLayout? = null
  private var refreshOffset: Int? = null

  private var onScroll: Callback<(FlyckListScrollEvent) -> Unit>? = null
  // Reuse primitive fields instead of allocating a list of boxed numbers on every scroll.
  private var reported = false
  private var reportedOffset = 0L
  private var reportedContent = 0L
  private var reportedWidth = 0
  private var reportedHeight = 0
  private var reportedFirst = -1
  private var reportedLast = -1
  private var reportedHorizontal = false
  private var trackedOffset = 0L
  /** [1] Pixel offset of each row's leading edge when every row declares its size, else null. */
  private var declaredStarts: LongArray? = null
  /** [6] Pixels per second of the current fling, negative toward the top. */
  private var flingVelocity = 0f
  private var lastScrollNanos = 0L
  private var edgeHit: Pair<Float, Long>? = null

  /** [13] Binds the next rows in idle frame time; see RenderAhead. */
  private val renderAhead = RenderAhead(
    recycler,
    layout,
    bind = { holder, position -> @Suppress("UNCHECKED_CAST") adapter.bindViewHolder(holder as Holder, position) },
    typeAt = { rows[it].viewType },
    idAt = { rows[it].stableId },
    count = { rows.size },
    sizeAt = { position ->
      val starts = declaredStarts
      if (starts != null && position + 1 <= rows.size) (starts[position + 1] - starts[position]).toInt() else -1
    },
  )

  /** [17] Called with 1 (moderate) or 2 (critical) when the system asks the app to trim memory. */
  private var onMemoryPressure: Callback<(Double) -> Unit>? = null
  private val pool = Pool()
  private val memoryCallbacks = object : ComponentCallbacks2 {
    override fun onTrimMemory(level: Int) = trimMemory(level)
    override fun onConfigurationChanged(newConfig: Configuration) {}
    @Deprecated("Deprecated in Java")
    override fun onLowMemory() = trimMemory(80)
  }

  init {
    nativeState.bind(this)
    RuntimeResources.register(this)
    shell.context.applicationContext.registerComponentCallbacks(memoryCallbacks)
    recycler.layoutManager = layout
    recycler.setRecycledViewPool(pool)
    recycler.setViewCacheExtension(renderAhead)
    recycler.clipToPadding = false
    recycler.itemAnimator = null
    animator.supportsChangeAnimations = false
    adapter.setHasStableIds(true)
    recycler.adapter = adapter
    recycler.addOnScrollListener(object : RecyclerView.OnScrollListener() {
      override fun onScrollStateChanged(view: RecyclerView, state: Int) {
        // Any user scroll ends the anchor, as on iOS.
        if (state != RecyclerView.SCROLL_STATE_IDLE) clearAnchor()
        // [6] A fling toward the top that stopped because the loaded rows ran out.
        edgeHit = if (state == RecyclerView.SCROLL_STATE_IDLE && !horizontal && flingVelocity < 0 &&
          !view.canScrollVertically(-1)) Pair(flingVelocity, System.nanoTime()) else null
        if (state != RecyclerView.SCROLL_STATE_SETTLING) { flingVelocity = 0f; lastScrollNanos = 0L }
      }

      override fun onScrolled(view: RecyclerView, dx: Int, dy: Int) {
        if (view.scrollState == RecyclerView.SCROLL_STATE_SETTLING && !horizontal) {
          val now = System.nanoTime()
          if (lastScrollNanos != 0L && now > lastScrollNanos) flingVelocity = dy * 1e9f / (now - lastScrollNanos)
          lastScrollNanos = now
        }
        trackedOffset += if (horizontal) dx else dy
        // Only for scrolls from code (scrollBy keeps the state idle): drags and flings have
        // RecyclerView's own prefetch, render-ahead there only held more rows and cost memory, and
        // rows bound ahead under a finger moved the content when a row arrived mid-drag.
        if (renderer != null && view.scrollState == RecyclerView.SCROLL_STATE_IDLE && !fingerDown && !holding) {
          renderAhead.moved(if (horizontal) dx else dy)
        } else renderAhead.drop()
        reportOffset()
        updateSticky()
      }
    })
    // [3] A finger that lands while rows slide to follow an arrival stops them where they are.
    recycler.addOnItemTouchListener(object : RecyclerView.SimpleOnItemTouchListener() {
      override fun onInterceptTouchEvent(view: RecyclerView, event: MotionEvent): Boolean {
        if (event.actionMasked == MotionEvent.ACTION_DOWN && recycler.itemAnimator?.isRunning == true) {
          clearAnchor()
          holdRowsStill(if (horizontal) event.x else event.y)
        }
        return false
      }
    })
    shell.addView(recycler)
    shell.onLayoutRequested = { if (!applying) schedule() }
  }

  private val fingerDown get() = simulatedTouch || recycler.scrollState == RecyclerView.SCROLL_STATE_DRAGGING

  override var showsVerticalScrollIndicator: Boolean
    get() = recycler.isVerticalScrollBarEnabled
    set(value) { recycler.isVerticalScrollBarEnabled = value }

  override var showsHorizontalScrollIndicator: Boolean
    get() = recycler.isHorizontalScrollBarEnabled
    set(value) { recycler.isHorizontalScrollBarEnabled = value }

  // The current mode's rate: Power saving or an adaptive display can drop it to 60 Hz.
  override val refreshRate: Double
    get() {
      val display = recycler.display
        ?: (AndroidHost.context.getSystemService(Context.DISPLAY_SERVICE) as? DisplayManager)
          ?.getDisplay(Display.DEFAULT_DISPLAY)
      return (display?.refreshRate ?: 60f).toDouble()
    }

  override fun setOnScroll(callback: Callback<(FlyckListScrollEvent) -> Unit>?) {
    onScroll = callback
    reported = false
    // A ref or listener may be added after initial layout. Deliver its first metrics asynchronously.
    if (callback != null && recycler.isLaidOut) schedule()
  }

  override fun setHorizontal(horizontal: Boolean) {
    layout.orientation = if (horizontal) RecyclerView.HORIZONTAL else RecyclerView.VERTICAL
  }

  override fun setEstimatedItemSize(size: Double?) = Unit

  override fun setAnchorItemId(id: String?, alignment: Double?) {
    anchorAlignment = alignment ?: 0.0
    // [3] The finger owns the offset: dragging cancels the anchor, and an anchor asked for mid-drag
    // (a chat message arriving as a drag starts) would scroll the rows out from under it.
    anchorId = if (fingerDown) null else id
    findAnchor()
    schedule()
  }

  override fun simulateTouch(touching: Boolean) {
    simulatedTouch = touching
    if (touching) {
      clearAnchor()
      holdRowsStill(null)
    }
  }

  /** True while holdRowsStill moves the content back: not a scroll for render-ahead. */
  private var holding = false

  /**
   * [3] A finger landed while rows were still sliding: the follow of an arrival animates each row
   * from where it was to where the anchor puts it, and those slides ran on under the finger,
   * moving the touched row by up to a whole arrival (80 pt for a day and a message in a chat).
   * Ends them, then scrolls the content back by the slide still left, so the row under the finger
   * (at `at` on the scroll axis, or the first sliding row) stays where the finger found it.
   * Ending them in place instead of at the anchor's position cancels the follow, as a drag does.
   */
  private fun holdRowsStill(at: Float?) {
    val animator = recycler.itemAnimator ?: return
    if (!animator.isRunning) return
    val left = { view: View -> if (horizontal) view.translationX else view.translationY }
    var reference: View? = null
    for (index in 0 until layout.childCount) {
      val child = layout.getChildAt(index) ?: continue
      val slide = left(child)
      if (slide == 0f) continue
      if (reference == null) reference = child
      if (at == null) break
      val start = (if (horizontal) child.left else child.top) + slide
      val end = start + (if (horizontal) child.width else child.height)
      if (at >= start && at < end) {
        reference = child
        break
      }
    }
    val shift = reference?.let { left(it).roundToInt() } ?: 0
    animator.endAnimations()
    if (shift == 0) return
    holding = true
    try {
      if (horizontal) recycler.scrollBy(-shift, 0) else recycler.scrollBy(0, -shift)
    } finally {
      holding = false
    }
  }

  private fun clearAnchor() {
    anchorId = null
    anchorPosition = RecyclerView.NO_POSITION
  }

  private fun findAnchor() {
    val id = anchorId
    anchorPosition = when {
      id == null -> RecyclerView.NO_POSITION
      // A pinned chat anchors its last row.
      rows.lastOrNull()?.item?.id == id -> rows.size - 1
      // [12] The anchor's position from before the change, when the change was after it (a chat
      // anchored to its last row as a message arrives): no pass over every row.
      rows.getOrNull(anchorPosition)?.item?.id == id -> anchorPosition
      else -> rows.indexOfFirst { it.item.id == id }
    }
  }

  // [8] Sticky rows -------------------------------------------------------------------------------

  private var stickyIds: Array<String> = emptyArray()
  /** Row positions of the sticky ids in the current rows, ascending. */
  private var stickyPositions = IntArray(0)
  private val stickyState = ViewState(NitroViewGroup(shell.context))
  private val stickyContainer = HybridFlyckListCellView(stickyState)
  private val stickyCell = Cell(shell.context, stickyState)
  private var stickyShown: FlyckListItem? = null
  private val stickyHeights = mutableMapOf<String, Int>()

  override fun setStickyItemIds(ids: Array<String>) {
    stickyIds = ids
    stickyShown = null
    findStickyPositions()
    updateSticky()
  }

  private fun findStickyPositions() {
    if (stickyIds.isEmpty()) {
      stickyPositions = IntArray(0)
      return
    }
    val wanted = stickyIds.toHashSet()
    val found = ArrayList<Int>()
    for ((index, row) in rows.withIndex()) if (row.item.id in wanted) found.add(index)
    stickyPositions = found.toIntArray()
  }

  private fun hideSticky() {
    if (stickyCell.visibility != View.GONE) stickyCell.visibility = View.GONE
  }

  private fun updateSticky() {
    val positions = stickyPositions
    if (positions.isEmpty() || horizontal || closed) return hideSticky()
    val first = layout.findFirstVisibleItemPosition()
    if (first == RecyclerView.NO_POSITION) return hideSticky()
    // The last sticky row at or above the first visible row.
    var low = 0
    var high = positions.size - 1
    var slot = -1
    while (low <= high) {
      val mid = (low + high) ushr 1
      if (positions[mid] <= first) { slot = mid; low = mid + 1 } else high = mid - 1
    }
    if (slot < 0) return hideSticky()
    val position = positions[slot]
    val row = rows.getOrNull(position) ?: return hideSticky()
    val own = layout.findViewByPosition(position)
    // Not stuck yet: the row itself is fully in place at the top.
    if (own != null && own.top >= recycler.paddingTop) return hideSticky()
    val starts = declaredStarts
    val height = when {
      starts != null && position < rows.size -> (starts[position + 1] - starts[position]).toInt()
      own != null -> own.height.also { stickyHeights[row.item.id] = it }
      else -> stickyHeights[row.item.id] ?: return hideSticky()
    }
    var top = 0
    val nextPosition = positions.getOrNull(slot + 1)
    if (nextPosition != null) {
      val next = layout.findViewByPosition(nextPosition)
      if (next != null) top = minOf(0, next.top - recycler.paddingTop - height)
    }
    if (stickyCell.parent == null) shell.addView(stickyCell)
    stickyCell.visibility = View.VISIBLE
    val width = recycler.width - recycler.paddingLeft - recycler.paddingRight
    val render = renderer
    if (stickyShown != row.item && render != null) {
      stickyShown = row.item
      val density = nativeState.density
      stickyState.layoutNode.setLayoutConstraints((width / density), (height / density))
      stickyState.setFrame(Frame(0.0, 0.0, width / density.toDouble(), height / density.toDouble()))
      render.callSync(STICKY_CELL_ID, stickyContainer, row.item.id, position.toDouble())
    }
    stickyCell.mainAxisPixels = height
    stickyCell.measure(
      View.MeasureSpec.makeMeasureSpec(width, View.MeasureSpec.EXACTLY),
      View.MeasureSpec.makeMeasureSpec(height, View.MeasureSpec.EXACTLY),
    )
    val left = recycler.paddingLeft
    val y = recycler.paddingTop + top
    stickyCell.layout(left, y, left + width, y + height)
  }

  override fun setContentPadding(padding: FlyckListInsets) {
    val edges = doubleArrayOf(padding.top, padding.right, padding.bottom, padding.left)
    require(edges.all { it.isFinite() && it >= 0 }) { "List contentPadding edges must be finite and non-negative." }
    this.padding = padding
    paddingDensity = null
    schedule()
  }

  override fun setRefreshControl(onRefresh: Callback<() -> Unit>, refreshing: Boolean, offset: Double, tint: Double?) {
    if (horizontal) return
    require(offset.isFinite()) { "List refresh indicator offset must be finite." }
    val control = refresh ?: SwipeRefreshLayout(shell.context).also {
      shell.removeView(recycler)
      it.addView(recycler)
      shell.addView(it)
      refresh = it
      schedule()
    }
    control.setOnRefreshListener { onRefresh.callSync() }
    val density = nativeState.density
    val top = (offset * density).roundToInt()
    if (refreshOffset != top) {
      val diameter = control.progressCircleDiameter
      control.setProgressViewOffset(false, top - diameter, top + (64 * density).roundToInt() - diameter)
      refreshOffset = top
    }
    control.setColorSchemeColors(tint?.let(ViewState::colorToArgb) ?: Color.BLACK)
    if (control.isRefreshing != refreshing) control.isRefreshing = refreshing
  }

  override fun clearRefreshControl() {
    val control = refresh ?: return
    control.setOnRefreshListener(null)
    control.isRefreshing = false
    control.removeView(recycler)
    shell.removeView(control)
    shell.addView(recycler)
    refresh = null
    refreshOffset = null
    schedule()
  }

  override fun applySnapshot(
    items: Array<FlyckListItem>,
    animated: Boolean,
    renderer: Callback<(Double, HybridViewSpec, String, Double) -> Unit>,
    onApplied: Callback<() -> Unit>,
  ) {
    check(pending == null && completion == null) { "List snapshots must be applied one at a time." }
    pending = Pending(items, animated, renderer, onApplied)
    schedule()
  }

  override fun applySnapshotChanges(
    start: Double,
    deleteCount: Double,
    inserted: Array<FlyckListItem>,
    updatedIndices: DoubleArray,
    updated: Array<FlyckListItem>,
    animated: Boolean,
    renderer: Callback<(Double, HybridViewSpec, String, Double) -> Unit>,
    onApplied: Callback<() -> Unit>,
  ) {
    check(pending == null && completion == null) { "List snapshots must be applied one at a time." }
    // The change applies to the rows applied last; rebuild the full list from them here, so only
    // the changed items crossed from JavaScript.
    val base = rows
    val from = start.toInt()
    val removed = deleteCount.toInt()
    require(from in 0..base.size && removed >= 0 && from + removed <= base.size) { "List change is outside the rows." }
    val indices = IntArray(updatedIndices.size) { updatedIndices[it].toInt() }
    require(indices.all { it in 0 until base.size - removed + inserted.size }) { "List change is outside the rows." }
    // [12] The change is applied to the rows in place (see applyChange): rebuilding all of them
    // allocated a row object, compared an item and copied two arrays per row for every message
    // appended to a long chat.
    pending = Pending(null, animated, renderer, onApplied, Change(from, removed, inserted, indices, updated))
    schedule()
  }

  override fun clearDataSource() {
    generation += 1
    pending = null
    completion = null
    renderer = null
    clearAnchor()
    clearRequested = true
    schedule()
  }

  override fun getFrame(): Frame = nativeState.layoutFrame

  override fun setFrame(frame: Frame) {
    if (nativeState.layoutFrame == frame) return
    nativeState.layoutFrame = frame
    schedule()
  }

  private fun schedule() {
    if (scheduled) return
    scheduled = true
    handler.post(flush)
  }

  private fun applyPending() {
    scheduled = false
    applying = true
    try {
      if (clearRequested) clearRows()
      if (closed) return
      val frame = nativeState.layoutFrame
      if (appliedFrame != frame) {
        appliedFrame = frame
        nativeState.setFrame(frame)
      }
      val density = nativeState.density
      val insets = padding
      if (insets != null && paddingDensity != density) {
        paddingDensity = density
        recycler.setPadding(
          (insets.left * density).roundToInt(),
          (insets.top * density).roundToInt(),
          (insets.right * density).roundToInt(),
          (insets.bottom * density).roundToInt(),
        )
      }
      val width = shell.width
      val height = shell.height
      val crossPixels = if (horizontal) height - recycler.paddingTop - recycler.paddingBottom
      else width - recycler.paddingLeft - recycler.paddingRight
      val cross = crossPixels.coerceAtLeast(0) / density.toDouble()
      val crossChanged = cross != crossAxisSize
      crossAxisSize = cross
      val update = pending
      pending = null
      if (update != null) applyRows(update)
      val applied = generation
      if (crossChanged) {
        renderAhead.drop()
        adapter.notifyItemRangeChanged(0, rows.size)
      }
      val anchored = width > 0 && height > 0 && anchorPosition != RecyclerView.NO_POSITION
      // A self-sizing row must be laid out before it can be aligned.
      if (anchored && layout.findViewByPosition(anchorPosition) == null) {
        layout.scrollToPositionWithOffset(anchorPosition, 0)
      }
      layOut(width, height)
      // A smaller viewport keeps the first row in place, which can push an anchored row at the
      // bottom out of layout. Bring it back at the new size before aligning it.
      if (anchored && layout.findViewByPosition(anchorPosition) == null) {
        layout.scrollToPositionWithOffset(anchorPosition, 0)
        layOut(width, height)
      }
      if (anchored) alignAnchor()
      reportOffset()
      updateSticky()
      if (update != null) {
        val running = recycler.itemAnimator
        // Animations also finish when the activity is destroyed (a configuration change such as
        // dark mode recreates it) and the JavaScript runtime is detached: never call into it from
        // there. The callback runs on a later frame, once the list is on a window again.
        if (running == null) complete(applied) else running.isRunning { handler.post { completeWhenAttached(applied) } }
      }
    } finally {
      applying = false
    }
  }

  private fun layOut(width: Int, height: Int) {
    val content = refresh ?: recycler
    content.measure(
      View.MeasureSpec.makeMeasureSpec(width, View.MeasureSpec.EXACTLY),
      View.MeasureSpec.makeMeasureSpec(height, View.MeasureSpec.EXACTLY),
    )
    content.layout(0, 0, width, height)
  }

  private fun alignAnchor() {
    val cell = layout.findViewByPosition(anchorPosition) ?: return
    if (horizontal) {
      val viewport = recycler.width - recycler.paddingLeft - recycler.paddingRight
      val slack = ((viewport - layout.getDecoratedMeasuredWidth(cell)) * anchorAlignment).roundToInt()
      val distance = if (recycler.layoutDirection == View.LAYOUT_DIRECTION_RTL) {
        layout.getDecoratedRight(cell) - recycler.width + recycler.paddingRight + slack
      } else {
        layout.getDecoratedLeft(cell) - recycler.paddingLeft - slack
      }
      if (distance != 0) recycler.scrollBy(distance, 0)
    } else {
      val viewport = recycler.height - recycler.paddingTop - recycler.paddingBottom
      val slack = ((viewport - layout.getDecoratedMeasuredHeight(cell)) * anchorAlignment).roundToInt()
      val distance = layout.getDecoratedTop(cell) - recycler.paddingTop - slack
      if (distance != 0) recycler.scrollBy(0, distance)
    }
  }

  /** How far the first laid out row's leading edge sits before the padded leading edge, in pixels. */
  private fun leadDistance(cell: View): Long = when {
    !horizontal -> (recycler.paddingTop - cell.top).toLong()
    recycler.layoutDirection == View.LAYOUT_DIRECTION_RTL -> (recycler.width - recycler.paddingRight - cell.right).toLong()
    else -> (recycler.paddingLeft - cell.left).toLong()
  }

  private fun reportOffset() {
    val first = layout.getChildAt(0)
    val starts = declaredStarts
    val offset = if (first == null) 0L else {
      val position = layout.getPosition(first)
      when {
        // [1] Every size is declared: the offset is exact wherever the list is.
        starts != null && position in rows.indices -> starts[position] + leadDistance(first)
        position == 0 -> leadDistance(first)
        // Past the first row and without declared sizes, follow the scrolled distance.
        else -> trackedOffset
      }
    }
    trackedOffset = offset
    // Programmatic scrolling needs trackedOffset even without an event consumer.
    val callback = onScroll ?: return
    val lead = if (horizontal) recycler.paddingLeft + recycler.paddingRight else recycler.paddingTop + recycler.paddingBottom
    val content = if (starts != null) starts[rows.size] + lead
    else (if (horizontal) recycler.computeHorizontalScrollRange() else recycler.computeVerticalScrollRange()).toLong()
    val firstVisible = if (rows.isEmpty()) -1 else layout.findFirstVisibleItemPosition()
    val lastVisible = if (rows.isEmpty()) -1 else layout.findLastVisibleItemPosition()
    if (reported && reportedOffset == offset && reportedContent == content &&
      reportedWidth == recycler.width && reportedHeight == recycler.height &&
      reportedFirst == firstVisible && reportedLast == lastVisible && reportedHorizontal == horizontal) return
    reported = true
    reportedOffset = offset
    reportedContent = content
    reportedWidth = recycler.width
    reportedHeight = recycler.height
    reportedFirst = firstVisible
    reportedLast = lastVisible
    reportedHorizontal = horizontal
    val scale = nativeState.density.toDouble()
    val point = if (horizontal) FlyckListPoint(offset / scale, 0.0) else FlyckListPoint(0.0, offset / scale)
    val viewport = FlyckListSize(recycler.width / scale, recycler.height / scale)
    val size = if (horizontal) FlyckListSize(content / scale, viewport.height) else FlyckListSize(viewport.width, content / scale)
    callback.callOnUI(FlyckListScrollEvent(point, size, viewport, firstVisible.toDouble(), lastVisible.toDouble()))
  }

  override fun scrollToOffset(offset: Double, animated: Boolean) {
    require(offset.isFinite()) { "List scrollToOffset needs a finite offset." }
    clearAnchor()
    recycler.stopScroll()
    val target = (offset * nativeState.density).roundToInt()
    val starts = declaredStarts
    var distance = (target - trackedOffset).toInt()
    val viewport = if (horizontal) recycler.width else recycler.height
    if (!animated && starts != null && rows.isNotEmpty()) {
      // [1] Within a screen, scroll by the exact difference: RecyclerView moves the laid out rows and
      // binds only those that come in. Placing the row again relaid out every row, every frame, so
      // a list driven frame by frame (a scripted or synced scroll) cost far more than a drag.
      if (viewport > 0 && kotlin.math.abs(distance) < viewport && layout.childCount > 0 && !recycler.isLayoutRequested) {
        if (distance != 0) {
          if (horizontal) recycler.scrollBy(distance, 0) else recycler.scrollBy(0, distance)
        }
        return
      }
      placeExactly(target, starts)
      return
    }
    if (distance == 0) return
    if (animated) {
      // [10] A long animated scroll (a jump of many screens) first moves without animation to one
      // screen short of the target, then animates that last screen. smoothScrollBy would lay out
      // and bind every row on the way, hundreds per jump, each a React render on the UI thread.
      if (starts != null && rows.isNotEmpty() && viewport > 0 && kotlin.math.abs(distance) > viewport * 2) {
        placeExactly(target - Integer.signum(distance) * viewport, starts)
        layOut(shell.width, shell.height)
        reportOffset()
        distance = (target - trackedOffset).toInt()
      }
      if (horizontal) recycler.smoothScrollBy(distance, 0) else recycler.smoothScrollBy(0, distance)
    } else {
      if (horizontal) recycler.scrollBy(distance, 0) else recycler.scrollBy(0, distance)
    }
  }

  /** [1] Exact: finds the row that holds the pixel offset and places it. */
  private fun placeExactly(target: Int, starts: LongArray) {
    val lead = if (horizontal) recycler.paddingLeft else recycler.paddingTop
    val inContent = (target - lead).toLong().coerceAtLeast(0L)
    var position = starts.binarySearch(inContent, 0, rows.size)
    if (position < 0) position = -position - 2
    position = position.coerceIn(0, rows.size - 1)
    layout.scrollToPositionWithOffset(position, -(inContent - starts[position]).toInt())
  }

  private fun clearRows() {
    clearRequested = false
    recycler.stopScroll()
    recycler.itemAnimator?.endAnimations()
    renderAhead.drop()
    val count = rows.size
    bindEpoch++
    rows = emptyList()
    declaredStarts = null
    if (closed) recycler.adapter = null else adapter.notifyItemRangeRemoved(0, count)
  }

  private fun applyRows(update: Pending) {
    renderAhead.drop()
    val change = update.change
    if (change != null) return applyChange(update, change)
    generation += 1
    val previous = rows
    val items = update.items!!
    // [9] The changed middle: rows outside the common prefix and suffix. A chat append or a page
    // prepend touches only the ends; DiffUtil compared all 10,000 rows on every message.
    val limit = minOf(previous.size, items.size)
    var prefix = 0
    while (prefix < limit && previous[prefix].item.id == items[prefix].id) prefix++
    var suffix = 0
    while (suffix < limit - prefix && previous[previous.size - 1 - suffix].item.id == items[items.size - 1 - suffix].id) suffix++
    val removedEnd = previous.size - suffix
    val addedEnd = items.size - suffix
    val removedIds = HashMap<String, Long>(maxOf(16, (removedEnd - prefix) * 2))
    for (index in prefix until removedEnd) removedIds[previous[index].item.id] = previous[index].stableId
    var moved = false
    val next = ArrayList<Row>(items.size)
    for (index in 0 until prefix) next.add(previous[index].copy(item = items[index]))
    for (index in prefix until addedEnd) {
      val item = items[index]
      val kept = removedIds[item.id]
      if (kept != null) moved = true
      next.add(Row(item, kept ?: nextStableId++, viewTypes.getOrPut(item.type) { viewTypes.size }))
    }
    for (index in addedEnd until items.size) {
      next.add(previous[index - items.size + previous.size].copy(item = items[index]))
    }
    val changed = ArrayList<Int>()
    for (index in 0 until prefix) if (previous[index].item != items[index]) changed.add(index)
    for (index in addedEnd until items.size) {
      if (previous[index - items.size + previous.size].item != items[index]) changed.add(index)
    }
    recycler.itemAnimator?.endAnimations()
    recycler.itemAnimator = if (update.animated) animator else null
    if (removedEnd > prefix) bindEpoch++
    rows = next
    declaredStarts = declaredStarts(next, previousStarts = declaredStarts, unchangedBelow = minOf(prefix, changed.firstOrNull() ?: prefix))
    findAnchor()
    findStickyPositions()
    renderer = update.renderer
    completion = update.onApplied
    // LinearLayoutManager keeps its first laid out row where it is through these notifications,
    // so rows inserted or removed above the viewport do not move what is on screen.
    if (moved) {
      // Rows moved: stable ids let RecyclerView keep their views.
      adapter.notifyDataSetChanged()
    } else {
      if (removedEnd > prefix) adapter.notifyItemRangeRemoved(prefix, removedEnd - prefix)
      if (addedEnd > prefix) adapter.notifyItemRangeInserted(prefix, addedEnd - prefix)
      // [7] Not when only its index changed: renderers look the index up when they need it.
      for (index in changed) adapter.notifyItemChanged(index)
    }
    continueFlingAtEdge()
  }

  /** [6] Rows arrived above a fling that stopped at the top a moment ago: fling on. */
  private fun continueFlingAtEdge() {
    val hit = edgeHit
    edgeHit = null
    if (hit != null && System.nanoTime() - hit.second < 600_000_000L && !fingerDown &&
      recycler.scrollState == RecyclerView.SCROLL_STATE_IDLE && recycler.canScrollVertically(-1)
    ) {
      recycler.post { if (!fingerDown) recycler.fling(0, hit.first.roundToInt()) }
    }
  }

  /** [12] Applies a change from applySnapshotChanges to the rows in place: O(changed rows). */
  private fun applyChange(update: Pending, change: Change) {
    generation += 1
    val list = rows as? ArrayList<Row> ?: ArrayList(rows)
    val from = change.start
    val removedEnd = from + change.deleteCount
    val removedIds = HashMap<String, Long>()
    for (index in from until removedEnd) removedIds[list[index].item.id] = list[index].stableId
    var moved = false
    val added = ArrayList<Row>(change.inserted.size)
    for (item in change.inserted) {
      val kept = removedIds[item.id]
      if (kept != null) moved = true
      added.add(Row(item, kept ?: nextStableId++, viewTypes.getOrPut(item.type) { viewTypes.size }))
    }
    // A row both removed and inserted moved: take the general path, which keeps its view.
    if (moved) {
      val items = ArrayList<FlyckListItem>(list.size - change.deleteCount + added.size)
      for (index in 0 until from) items.add(list[index].item)
      items.addAll(change.inserted)
      for (index in removedEnd until list.size) items.add(list[index].item)
      for ((slot, index) in change.updatedIndices.withIndex()) items[index] = change.updated[slot]
      return applyRows(Pending(items.toTypedArray(), update.animated, update.renderer, update.onApplied))
    }
    if (change.deleteCount > 0) {
      bindEpoch++
      list.subList(from, removedEnd).clear()
    }
    if (added.isNotEmpty()) list.addAll(from, added)
    val changed = ArrayList<Int>()
    var firstSizeChange = Int.MAX_VALUE
    for ((slot, index) in change.updatedIndices.withIndex()) {
      val item = change.updated[slot]
      val row = list[index]
      if (row.item == item) continue
      val size = { it: FlyckListItem -> if (horizontal) it.width else it.height }
      if (size(row.item) != size(item)) firstSizeChange = minOf(firstSizeChange, index)
      list[index] = row.copy(item = item)
      changed.add(index)
    }
    recycler.itemAnimator?.endAnimations()
    recycler.itemAnimator = if (update.animated) animator else null
    // Shift the anchor's position with the rows, so findAnchor finds it without a search.
    if (anchorPosition >= removedEnd) anchorPosition += added.size - change.deleteCount
    rows = list
    declaredStarts = declaredStarts(list, previousStarts = declaredStarts, unchangedBelow = minOf(from, firstSizeChange))
    findAnchor()
    findStickyPositions()
    renderer = update.renderer
    completion = update.onApplied
    if (change.deleteCount > 0) adapter.notifyItemRangeRemoved(from, change.deleteCount)
    if (added.isNotEmpty()) adapter.notifyItemRangeInserted(from, added.size)
    for (index in changed) adapter.notifyItemChanged(index)
    continueFlingAtEdge()
  }

  /**
   * [1] The pixel offset of each row when every row has a declared size. Edges are rounded from the
   * running total in points, not size by size: rounding each row on its own drifted by hundreds of
   * points over 10,000 rows, so the offsets JavaScript computed from the same sizes (end of list,
   * maintainScrollAtEnd) never matched. Each cell is then given exactly the pixels between its edges.
   */
  private fun declaredStarts(rows: List<Row>, previousStarts: LongArray? = null, unchangedBelow: Int = 0): LongArray? {
    val density = nativeState.density.toDouble()
    // One extra slot: the total length, which onScroll reports as the content size.
    val starts = LongArray(rows.size + 1)
    var points = 0.0
    var from = 0
    // Rows below `unchangedBelow` kept their sizes: copy their edges, and resume the running total
    // in points from the last of them (sizes are the declared points, so the sum is exact).
    if (previousStarts != null && unchangedBelow > 0 && unchangedBelow < previousStarts.size && previousPoints.size > unchangedBelow) {
      System.arraycopy(previousStarts, 0, starts, 0, unchangedBelow)
      from = unchangedBelow
      points = previousPoints[unchangedBelow]
    }
    val pointsAt = DoubleArray(rows.size + 1)
    if (from > 0) System.arraycopy(previousPoints, 0, pointsAt, 0, from)
    for (index in from until rows.size) {
      val row = rows[index]
      val size = (if (horizontal) row.item.width else row.item.height) ?: return null.also { previousPoints = DoubleArray(0) }
      starts[index] = Math.round(points * density)
      pointsAt[index] = points
      points += size
    }
    starts[rows.size] = Math.round(points * density)
    pointsAt[rows.size] = points
    previousPoints = pointsAt
    return starts
  }

  /** The running total in points at each row's edge, from the last declaredStarts. */
  private var previousPoints = DoubleArray(0)

  private fun completeWhenAttached(applied: Long) {
    if (closed) return
    if (shell.isAttachedToWindow) {
      complete(applied)
      return
    }
    shell.addOnAttachStateChangeListener(
      object : View.OnAttachStateChangeListener {
        override fun onViewAttachedToWindow(view: View) {
          view.removeOnAttachStateChangeListener(this)
          if (!closed) complete(applied)
        }

        override fun onViewDetachedFromWindow(view: View) {}
      },
    )
  }

  private fun complete(applied: Long) {
    if (generation != applied) return
    val callback = completion
    completion = null
    callback?.callSync()
  }

  // iOS prewarms a cell per new row type (its first row of a type cost 6-16 ms). On Android the
  // first bind of a type costs no more than any other bind into a new cell (0.4-0.9 ms for the
  // list bench's photo row in a Release build), so prewarming there had nothing to save.
  override fun setPrewarmRowsPerType(count: Double) {}

  override fun setRenderAheadScale(scale: Double) {
    renderAhead.scale = scale
  }

  override fun setOnMemoryPressure(callback: Callback<(Double) -> Unit>?) {
    onMemoryPressure = callback
  }

  /**
   * [17] Trim levels as numbers (the constants are deprecated from API 34): 5 running moderate,
   * 10 running low, 15 running critical, 20 UI hidden, 40 background, 60 moderate, 80 complete.
   */
  private fun trimMemory(level: Int) {
    if (closed || level < 5) return
    val pressure = if (level == 15 || level >= 60) 2 else 1
    renderAhead.drop()
    if (pressure == 2) pool.trim()
    onMemoryPressure?.callSync(pressure.toDouble())
  }

  override fun close() {
    if (closed) return
    closed = true
    onScroll = null
    onMemoryPressure = null
    shell.context.applicationContext.unregisterComponentCallbacks(memoryCallbacks)
    shell.onLayoutRequested = null
    clearRefreshControl()
    clearDataSource()
    RuntimeResources.unregister(this)
  }

  override fun dispose() {
    close()
    super.dispose()
  }

  private inner class Adapter : RecyclerView.Adapter<Holder>() {
    override fun getItemCount() = rows.size
    override fun getItemId(position: Int) = rows[position].stableId
    override fun getItemViewType(position: Int) = rows[position].viewType

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): Holder {
      val state = ViewState(NitroViewGroup(parent.context))
      val container = HybridFlyckListCellView(state)
      val cell = Cell(parent.context, state)
      cell.layoutParams = RecyclerView.LayoutParams(
        if (horizontal) ViewGroup.LayoutParams.WRAP_CONTENT else ViewGroup.LayoutParams.MATCH_PARENT,
        if (horizontal) ViewGroup.LayoutParams.MATCH_PARENT else ViewGroup.LayoutParams.WRAP_CONTENT,
      )
      return Holder(cell, container, nextCellId++)
    }

    override fun onBindViewHolder(holder: Holder, position: Int) {
      val render = renderer ?: return
      val item = rows[position].item
      val content = holder.container.nativeState
      val width = item.width ?: if (horizontal) null else crossAxisSize
      val height = item.height ?: if (horizontal) crossAxisSize else null
      val resized = holder.width != width || holder.height != height
      if (resized) {
        holder.width = width
        holder.height = height
        content.layoutNode.setLayoutConstraints(width?.toFloat() ?: Float.NaN, height?.toFloat() ?: Float.NaN)
      }
      // A declared size is the cell's size before React renders, so the row measures exactly.
      val frame = Frame(0.0, 0.0, width ?: content.layoutFrame.width, height ?: content.layoutFrame.height)
      if (content.layoutFrame != frame || content.view.isLayoutRequested) content.setFrame(frame)
      val starts = declaredStarts
      holder.cell.mainAxisPixels =
        if (starts != null && position < rows.size) (starts[position + 1] - starts[position]).toInt() else -1
      holder.cell.horizontal = horizontal
      // [15] The cell already shows this item at this version and size (a row scrolled out and back
      // in, a rebind after rows moved): its React content is current, so no render on the UI thread.
      if (!resized && holder.boundId == item.id && holder.boundVersion == item.version && holder.boundEpoch == bindEpoch) return
      render.callSync(holder.cellId.toDouble(), holder.container, item.id, position.toDouble())
      holder.boundId = item.id
      holder.boundVersion = item.version
      holder.boundEpoch = bindEpoch
    }
  }

  /**
   * [14] RecyclerView's pool keeps a few spare cells per row type and drops the rest. A dropped
   * cell's React content (its portal, row tree and native views) stayed alive in JavaScript for the
   * list's lifetime: after a long scroll or a few jumps an Android list held over a thousand views.
   * Dropped cells now release that content. Pools are a little deeper than RecyclerView's default
   * of 5, so fewer cells are dropped and rebuilt when the scroll direction flips.
   */
  private inner class Pool : RecyclerView.RecycledViewPool() {
    private val sized = HashSet<Int>()

    override fun putRecycledView(scrap: RecyclerView.ViewHolder) {
      val type = scrap.itemViewType
      if (sized.add(type)) setMaxRecycledViews(type, POOL_DEPTH)
      if (getRecycledViewCount(type) >= POOL_DEPTH && scrap is Holder) {
        dropped.add(scrap)
        handler.removeCallbacks(releaseDropped)
        handler.post(releaseDropped)
        return
      }
      super.putRecycledView(scrap)
    }

    /** [17] Takes every spare cell out of the pool and releases its React content. */
    fun trim() {
      for (type in sized) {
        while (true) {
          val holder = getRecycledView(type) ?: break
          if (holder is Holder) dropped.add(holder)
        }
      }
      if (dropped.isNotEmpty()) {
        handler.removeCallbacks(releaseDropped)
        handler.post(releaseDropped)
      }
    }
  }

  private fun releaseDropped() {
    if (dropped.isEmpty()) return
    val render = renderer
    val cells = dropped.toList()
    dropped.clear()
    if (render == null || closed) return
    // index -1: the JavaScript List's signal to release the cell (patches/nitro-ui-renderer).
    for (holder in cells) render.callSync(holder.cellId.toDouble(), holder.container, "", -1.0)
  }

  private data class Row(val item: FlyckListItem, val stableId: Long, val viewType: Int)

  private class Pending(
    /** Every row, or null when `change` describes the update. */
    val items: Array<FlyckListItem>?,
    val animated: Boolean,
    val renderer: Callback<(Double, HybridViewSpec, String, Double) -> Unit>,
    val onApplied: Callback<() -> Unit>,
    val change: Change? = null,
  )

  /** [12] A change to the rows applied last, from applySnapshotChanges. */
  private class Change(
    val start: Int,
    val deleteCount: Int,
    val inserted: Array<FlyckListItem>,
    val updatedIndices: IntArray,
    val updated: Array<FlyckListItem>,
  )

  private class Holder(val cell: Cell, val container: HybridFlyckListCellView, val cellId: Int) :
    RecyclerView.ViewHolder(cell) {
    var width: Double? = null
    var height: Double? = null
    /** [15] What the cell's React content shows, as of its last bind. */
    var boundId: String? = null
    var boundVersion = 0.0
    var boundEpoch = -1L
  }

  /** A row: as large as its content's layout frame, which a declared size fixes. */
  private class Cell(context: Context, private val content: ViewState) : ViewGroup(context) {
    /** [1] Exact pixels on the scroll axis from the declared edges, or -1 to round the frame. */
    var mainAxisPixels = -1
    var horizontal = false

    init {
      addView(content.view)
    }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
      var width = (content.layoutFrame.width * content.density).roundToInt().coerceAtLeast(0)
      var height = (content.layoutFrame.height * content.density).roundToInt().coerceAtLeast(0)
      if (mainAxisPixels >= 0) {
        if (horizontal) width = mainAxisPixels else height = mainAxisPixels
      }
      setMeasuredDimension(resolveSize(width, widthMeasureSpec), resolveSize(height, heightMeasureSpec))
      content.view.measure(
        MeasureSpec.makeMeasureSpec(width, MeasureSpec.EXACTLY),
        MeasureSpec.makeMeasureSpec(height, MeasureSpec.EXACTLY),
      )
    }

    override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
      content.view.layout(0, 0, content.view.measuredWidth, content.view.measuredHeight)
    }
  }

  private class Shell(context: Context) : NitroViewGroup(context) {
    var onLayoutRequested: (() -> Unit)? = null

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
      setMeasuredDimension(MeasureSpec.getSize(widthMeasureSpec), MeasureSpec.getSize(heightMeasureSpec))
    }

    // Ancestors can lay out during React's commit; only the posted update drives the cells.
    override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
      onLayoutRequested?.invoke()
    }
  }

  companion object : HybridFlyckListViewSpec.Companion {
    /** The sticky overlay's cell id for the JavaScript renderer; never a real cell's. */
    private const val STICKY_CELL_ID = -1.0
    /** [14] Spare cells kept per row type. */
    private const val POOL_DEPTH = 8

    override fun constructor(queueMicrotask: Callback<(Callback<() -> Unit>) -> Unit>): HybridFlyckListView {
      val shell = Shell(AndroidHost.context)
      return HybridFlyckListView(shell, ViewState(shell))
    }
  }
}

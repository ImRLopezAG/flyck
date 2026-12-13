package com.margelo.nitro.flyck_list

import android.view.Choreographer
import android.view.View
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView

// [13] Render-ahead within the frame budget. A row's bind renders its React content on the UI
// thread (NitroUI runs JavaScript there), so a row that scrolls in costs its whole render inside
// the frame that shows it. RecyclerView's own prefetch (GapWorker) runs only for touch scrolls and
// flings, not for scrollBy from code (a scripted or synced scroll), and binds one or two rows.
//
// After each frame in which the list moved, this binds the next rows in the scroll direction into
// spare holders while time remains before the next vsync, stopping when the measured average bind
// would not fit. How far ahead follows FlashList's and Legend List's draw distance: half a viewport,
// plus the distance the list travels in the time those binds take (velocity x average bind time),
// mostly ahead of the scroll direction. RecyclerView takes the bound holders through a
// ViewCacheExtension when the rows come into view, so their bind already happened in idle time.
//
// [17] Pressure: the frame budget follows the display's refresh rate frame by frame (an adaptive
// display switches between 60 and 120 Hz), `scale` from the JavaScript frame scheduler shrinks the
// reach (0 stops render-ahead and releases what it bound), and frames that arrive late back the
// reach off by half until on-time frames bring it back.
internal class RenderAhead(
  private val recycler: RecyclerView,
  private val layout: LinearLayoutManager,
  /** Binds `holder` to `position` through the adapter, as RecyclerView would. */
  private val bind: (RecyclerView.ViewHolder, Int) -> Unit,
  private val typeAt: (Int) -> Int,
  private val idAt: (Int) -> Long,
  private val count: () -> Int,
  /** The row's size on the scroll axis in pixels when declared, else -1. */
  private val sizeAt: (Int) -> Int,
) : RecyclerView.ViewCacheExtension() {
  private val ready = HashMap<Int, RecyclerView.ViewHolder>()
  private var direction = 0
  private var velocity = 0.0 // pixels per millisecond
  private var lastMoveNanos = 0L
  private var scheduled = false
  /**
   * Pixels the list scrolled since render-ahead last bound past them. Binds continue past the
   * frame budget until the rows bound ahead cover them: at one row per frame, a fast scroll
   * (FlashList's benchmark pattern moves about two rows a frame) outran render-ahead and the rest
   * bound inside the frame that showed them.
   */
  private var owed = 0
  /** Exponential average of a bind's duration, in nanoseconds. */
  var averageBindNanos = 4_000_000.0
    private set
  /** [17] Fraction of the reach to bind ahead, from the JavaScript scheduler's pressure. */
  var scale = 1.0
    set(value) {
      field = if (value.isFinite()) value.coerceIn(0.0, 1.0) else 1.0
      if (field == 0.0) drop()
    }
  /** [17] Backs off after late frames: halves on each, recovers a tenth per frame on time. */
  var backoff = 1.0
    private set

  /** The current frame budget: the display's mode can change while the list is on screen. */
  private fun frameNanos(): Long {
    val rate = recycler.display?.refreshRate ?: 60f
    return (1_000_000_000.0 / (if (rate >= 10f) rate else 60f)).toLong()
  }

  fun recordBind(nanos: Long) {
    averageBindNanos = averageBindNanos * 0.8 + nanos * 0.2
  }

  /** The list scrolled by `delta` pixels along its axis. */
  fun moved(delta: Int) {
    if (delta == 0 || scale == 0.0) return
    // A jump (an anchor or scrollToIndex placing a far row) is not a scroll: rows past it are not
    // the next ones the reader sees, and binding them only added work to each jump.
    if (kotlin.math.abs(delta) >= recycler.height) {
      direction = 0
      lastMoveNanos = 0L
      drop()
      return
    }
    val now = System.nanoTime()
    val sign = Integer.signum(delta)
    if (sign != direction) {
      direction = sign
      drop()
    }
    if (lastMoveNanos != 0L && now > lastMoveNanos) {
      val sample = kotlin.math.abs(delta) * 1e6 / (now - lastMoveNanos)
      velocity = velocity * 0.6 + sample * 0.4
    }
    lastMoveNanos = now
    owed = (owed + kotlin.math.abs(delta)).coerceAtMost(recycler.height)
    if (!scheduled) {
      scheduled = true
      Choreographer.getInstance().postFrameCallback(frame)
    }
  }

  private val frame = Choreographer.FrameCallback { frameTime ->
    // Runs at the start of the next frame, before its traversal; the work goes after it.
    recycler.post { work(frameTime) }
  }

  // A move while work is pending is folded into that work, so consecutive work calls can be
  // two vsyncs apart even at full FPS. Sample the very next vsync after each work frame instead.
  private var lastFrameTime = 0L
  private var sampleBudgetNanos = 0L
  private val sampleNextFrame = Choreographer.FrameCallback { frameTime ->
    val gap = frameTime - lastFrameTime
    if (lastFrameTime != 0L && gap > 0 && gap < sampleBudgetNanos * 4) {
      val late = gap > sampleBudgetNanos * 3 / 2
      backoff = if (late) (backoff * 0.5).coerceAtLeast(0.25) else (backoff + 0.1).coerceAtMost(1.0)
    }
  }

  private fun work(frameTime: Long) {
    scheduled = false
    if (direction == 0 || scale == 0.0 || count() == 0 || recycler.adapter == null || !recycler.isAttachedToWindow) return
    owed = owed.coerceAtLeast(0)
    val frameNanos = frameNanos()
    lastFrameTime = frameTime
    sampleBudgetNanos = frameNanos
    Choreographer.getInstance().postFrameCallback(sampleNextFrame)
    val deadline = frameTime + frameNanos - 2_000_000L
    val viewport = recycler.height.coerceAtLeast(1)
    val reach = ((viewport / 2 + (velocity * averageBindNanos / 1e6 * 2)) * scale * backoff).toInt()
    var position = if (direction > 0) layout.findLastVisibleItemPosition() else layout.findFirstVisibleItemPosition()
    if (position == RecyclerView.NO_POSITION) return
    val edge = layout.findViewByPosition(position) ?: return
    var distance = if (direction > 0) edge.bottom - recycler.height else -edge.top
    var bound = 0
    while (distance < reach) {
      position += direction
      if (position < 0 || position >= count()) break
      if (layout.findViewByPosition(position) != null) continue
      val existing = ready[position]
      if (existing == null || existing.itemId != idAt(position)) {
        if (existing != null) release(position)
        // Past the budget, keep binding until the rows bound cover the distance scrolled (at least
        // one): it runs right after this frame's draw was handed to the RenderThread, in parallel
        // with it, instead of inside the next frame's layout.
        if (bound > 0 && owed <= 0 && System.nanoTime() + averageBindNanos > deadline) {
          // Out of time this frame; continue on the next one while the list moves.
          if (!scheduled) { scheduled = true; Choreographer.getInstance().postFrameCallback(frame) }
          return
        }
        val type = typeAt(position)
        // Only holders RecyclerView has laid out before: their layout params carry the holder,
        // which RecyclerView reads back from a view the extension returns. A new one would not.
        val holder = recycler.recycledViewPool.getRecycledView(type) ?: return
        val start = System.nanoTime()
        bind(holder, position)
        recordBind(System.nanoTime() - start)
        ready[position] = holder
        bound++
        val boundSize = sizeAt(position)
        owed -= if (boundSize >= 0) boundSize else viewport / 8
      }
      val size = sizeAt(position)
      distance += if (size >= 0) size else viewport / 8
    }
    // Everything within reach is bound: nothing is owed.
    owed = 0
    // Stale rows far behind the scroll go back to the pool; fewer are kept under pressure.
    if (ready.size > (12 * scale * backoff).toInt().coerceAtLeast(2)) {
      val first = layout.findFirstVisibleItemPosition()
      val last = layout.findLastVisibleItemPosition()
      ready.keys.filter { it < first - 4 || it > last + 16 }.forEach { release(it) }
    }
  }

  override fun getViewForPositionAndType(recycler: RecyclerView.Recycler, position: Int, type: Int): View? {
    val holder = ready.remove(position) ?: return null
    if (holder.itemViewType != type || holder.itemId != idAt(position) || holder.itemView.parent != null) {
      this.recycler.recycledViewPool.putRecycledView(holder)
      return null
    }
    return holder.itemView
  }

  private fun release(position: Int) {
    val holder = ready.remove(position) ?: return
    if (holder.itemView.parent == null) recycler.recycledViewPool.putRecycledView(holder)
  }

  /** Rows changed or the direction flipped: bound rows may be at the wrong positions. */
  fun drop() {
    owed = 0
    lastFrameTime = 0L
    if (ready.isEmpty()) return
    for (position in ready.keys.toList()) release(position)
  }
}

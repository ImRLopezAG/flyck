package dev.flyck.listbench.flyck

import android.app.Activity
import android.graphics.Rect
import android.util.Log
import android.view.Choreographer
import android.view.View
import android.view.ViewGroup
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

/**
 * The list benchmark's native probe (docs/research/list-benchmark.md), the same file in all three
 * benchmark apps. On every frame it records the UI thread's frame interval and the list's visible
 * blank area: the part of the list's viewport that no rendered row covers.
 *
 * A row is a view as wide as the list whose height is one of the benchmark's exact row heights,
 * and it counts as rendered once it holds at least one drawn leaf view (its bubble, text or photo).
 * That reads what is on screen in the view hierarchy, the same way for every list, rather than
 * when each list's JavaScript committed a row. Each second it logs one BENCH_NATIVE line; the
 * driver sums the seconds inside a scenario. Blank area is in dp.
 */
class BenchNativeProbe(private val activity: Activity) : Choreographer.FrameCallback {
  private val rowHeights = doubleArrayOf(58.0, 80.0, 102.0, 124.0, 146.0, 175.0, 248.0, 303.0)
  private var last = 0L
  private var windowStart = 0L
  private var frames = 0
  private var janky = 0
  private var dropped = 0
  private var longest = 0L
  private var blankFrames = 0
  private var blankArea = 0.0
  private var maxBlank = 0.0
  private val rect = Rect()
  private val location = IntArray(2)

  fun start() {
    Choreographer.getInstance().postFrameCallback(this)
    // A frame callback runs before layout. Check the final viewport at pre-draw and
    // timestamp the actual frame submission, including the first layout of the list.
    val root = activity.window.decorView
    if (android.os.Build.VERSION.SDK_INT < 29) return
    root.viewTreeObserver.addOnPreDrawListener(object : android.view.ViewTreeObserver.OnPreDrawListener {
      override fun onPreDraw(): Boolean {
        val list = listView(root) ?: return true
        if (!root.isHardwareAccelerated || !list.canScrollVertically(-1) || list.canScrollVertically(1) ||
            list.height <= 0 || measureBlank(list) >= 0.5) return true
        root.viewTreeObserver.removeOnPreDrawListener(this)
        root.viewTreeObserver.registerFrameCommitCallback {
          Log.i("BENCH", "BENCH_FIRST_ROWS epochMs=${System.currentTimeMillis()}")
        }
        return true
      }
    })
  }

  override fun doFrame(frameTimeNanos: Long) {
    val budget = 1_000_000_000L / max(1f, activity.display?.refreshRate ?: 60f).toLong()
    if (last > 0) {
      val interval = frameTimeNanos - last
      frames++
      if (interval > budget * 3 / 2) janky++
      dropped += max(0, Math.round(interval.toDouble() / budget).toInt() - 1)
      longest = max(longest, interval)
    } else {
      windowStart = frameTimeNanos
    }
    last = frameTimeNanos
    val blank = measureBlank()
    if (blank > 0.5) {
      blankFrames++
      blankArea += blank
      maxBlank = max(maxBlank, blank)
    }
    if (frameTimeNanos - windowStart >= 1_000_000_000L) {
      Log.i(
        "BENCH",
        "BENCH_NATIVE epochMs=${System.currentTimeMillis()} frames=$frames janky=$janky dropped=$dropped " +
          "longestMs=${"%.1f".format(longest / 1e6)} seconds=${"%.3f".format((frameTimeNanos - windowStart) / 1e9)} " +
          "blankFrames=$blankFrames blankArea=${blankArea.toLong()} maxBlank=${maxBlank.toLong()}",
      )
      windowStart = frameTimeNanos
      frames = 0
      janky = 0
      dropped = 0
      longest = 0
      blankFrames = 0
      blankArea = 0.0
      maxBlank = 0.0
    }
    Choreographer.getInstance().postFrameCallback(this)
  }

  /** The largest vertically scrollable view on screen: the list. */
  private fun listView(root: View): ViewGroup? {
    var best: ViewGroup? = null
    var bestArea = 0L
    val stack = ArrayDeque<View>()
    stack.add(root)
    while (stack.isNotEmpty()) {
      val view = stack.removeLast()
      if (view.visibility != View.VISIBLE || view.alpha < 0.01f) continue
      if (view is ViewGroup) {
        val area = view.width.toLong() * view.height
        if ((view.canScrollVertically(1) || view.canScrollVertically(-1)) && area > bestArea) {
          best = view
          bestArea = area
        }
        for (index in 0 until view.childCount) stack.add(view.getChildAt(index))
      }
    }
    return best
  }

  private fun drawnLeaf(view: View): Boolean {
    if (view !is ViewGroup) return false
    val stack = ArrayDeque<View>()
    for (index in 0 until view.childCount) stack.add(view.getChildAt(index))
    while (stack.isNotEmpty()) {
      val child = stack.removeLast()
      if (child.visibility != View.VISIBLE || child.alpha < 0.01f || child.width < 1 || child.height < 1) continue
      if (child !is ViewGroup || child.childCount == 0) return true
      for (index in 0 until child.childCount) stack.add(child.getChildAt(index))
    }
    return false
  }

  private fun measureBlank(): Double {
    val root = activity.window?.decorView ?: return 0.0
    return measureBlank(listView(root) ?: return 0.0)
  }

  private fun measureBlank(list: ViewGroup): Double {
    val density = activity.resources.displayMetrics.density.toDouble()
    list.getLocationInWindow(location)
    val top = location[1]
    val bottom = top + list.height
    val width = list.width
    if (list.height <= 0) return 0.0
    val spans = ArrayList<IntArray>()
    val stack = ArrayDeque<View>()
    for (index in 0 until list.childCount) stack.add(list.getChildAt(index))
    while (stack.isNotEmpty()) {
      val view = stack.removeLast()
      if (view.visibility != View.VISIBLE || view.alpha < 0.01f) continue
      view.getLocationInWindow(location)
      val viewTop = location[1]
      val viewBottom = viewTop + view.height
      val heightDp = view.height / density
      if ((viewBottom <= top || viewTop >= bottom) && heightDp <= 310) continue
      if (abs(view.width - width) < 40 * density && rowHeights.any { abs(it - heightDp) < 1.0 }) {
        if (drawnLeaf(view)) spans.add(intArrayOf(max(viewTop, top), min(viewBottom, bottom)))
        continue
      }
      if (view is ViewGroup) for (index in 0 until view.childCount) stack.add(view.getChildAt(index))
    }
    spans.sortBy { it[0] }
    var covered = 0
    var end = top
    for (span in spans) {
      if (span[1] <= end) continue
      covered += span[1] - max(span[0], end)
      end = span[1]
    }
    return max(0, list.height - covered) / density
  }
}

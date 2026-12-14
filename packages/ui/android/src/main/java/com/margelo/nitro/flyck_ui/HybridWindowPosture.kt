package com.margelo.nitro.flyck_ui

import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import androidx.window.layout.FoldingFeature
import androidx.window.layout.WindowInfoTracker
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callSync
import com.margelo.nitro.renderer.ActivityAttachment
import com.margelo.nitro.renderer.AndroidHost
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch

/** Follow the renderer's activity across recreation, including changes without a window resize. */
class HybridWindowPosture : HybridWindowPostureSpec(), ActivityAttachment {
  private var listener: Callback<(Array<WindowFold>) -> Unit>? = null
  private var observation: Job? = null
  override var folds: Array<WindowFold> = emptyArray()
    private set

  override fun observe(listener: Callback<(Array<WindowFold>) -> Unit>) {
    stop()
    this.listener = listener
    AndroidHost.register(this)
    runCatching { AndroidHost.activity }.getOrNull()?.let(::onActivityAttached)
  }

  override fun onActivityAttached(activity: FragmentActivity) {
    observation?.cancel()
    if (listener == null) return
    observation = activity.lifecycleScope.launch {
      activity.repeatOnLifecycle(Lifecycle.State.STARTED) {
        WindowInfoTracker.getOrCreate(activity).windowLayoutInfo(activity).collect { info ->
          val density = activity.resources.displayMetrics.density.toDouble()
          folds = info.displayFeatures.filterIsInstance<FoldingFeature>().map { fold ->
            val bounds = fold.bounds
            WindowFold(
              x = bounds.left / density,
              y = bounds.top / density,
              width = bounds.width() / density,
              height = bounds.height() / density,
              orientation = if (fold.orientation == FoldingFeature.Orientation.VERTICAL)
                FoldOrientation.VERTICAL else FoldOrientation.HORIZONTAL,
              state = if (fold.state == FoldingFeature.State.HALF_OPENED)
                FoldState.HALFOPENED else FoldState.FLAT,
              separating = fold.isSeparating,
            )
          }.toTypedArray()
          listener?.callSync(folds)
        }
      }
    }
  }

  override fun onActivityDetached() {
    observation?.cancel()
    observation = null
    folds = emptyArray()
  }

  override fun stop() {
    listener = null
    onActivityDetached()
  }

  companion object : HybridWindowPostureSpec.Companion {
    override fun constructor(): HybridWindowPosture = HybridWindowPosture()
  }
}

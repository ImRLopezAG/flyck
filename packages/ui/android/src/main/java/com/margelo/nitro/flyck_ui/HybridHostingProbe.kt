package com.margelo.nitro.flyck_ui

import com.margelo.nitro.flyck.*

import android.view.ContextThemeWrapper
import com.google.android.material.button.MaterialButton
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState

/** Measures what hosting a Compose button costs against a Material View one inside Nitro's layout. */
class HybridHostingProbe
private constructor(private val hosted: HostedContent) :
  HybridHostingProbeSpec(), NativeView, ViewOperations by hosted.state {
  override val nativeState: ViewState = hosted.state

  init {
    nativeState.bind(this)
    hosted.onMeasure = { milliseconds ->
      timings = HostingTimings(timings.created, timings.creationMs, timings.measured + 1, timings.measureMs + milliseconds)
    }
  }

  // Props arrive one at a time; the control is rebuilt once after each update.
  private var needsBuild = true
  override var toolkit: HostingToolkit = HostingToolkit.CLASSIC
    set(value) { field = value; needsBuild = true }
  override var title: String = ""
    set(value) { field = value; needsBuild = true }

  override fun afterUpdate() {
    nativeState.afterUpdate()
    if (!needsBuild) return
    needsBuild = false
    val start = System.nanoTime()
    when (toolkit) {
      // Compose needs the Compose compiler plugin in the app's Android build, which Nitro UI's
      // runtime project does not apply.
      HostingToolkit.HOSTED -> throw UnsupportedOperationException("Compose hosting is not available in this build.")
      HostingToolkit.CLASSIC -> {
        val themed = ContextThemeWrapper(AndroidHost.context, com.google.android.material.R.style.Theme_Material3_DayNight)
        hosted.host(MaterialButton(themed).apply { text = title })
      }
    }
    timings = HostingTimings(timings.created + 1, timings.creationMs + (System.nanoTime() - start) / 1_000_000.0, timings.measured, timings.measureMs)
  }

  override fun readTimings(): HostingTimings = timings

  override fun resetTimings() {
    timings = HostingTimings(0.0, 0.0, 0.0, 0.0)
  }

  companion object : HybridHostingProbeSpec.Companion {
    // Totals across every probe, which the harness reads and resets.
    private var timings = HostingTimings(0.0, 0.0, 0.0, 0.0)

    override fun constructor(): HybridHostingProbe = HybridHostingProbe(HostedContent())
  }
}

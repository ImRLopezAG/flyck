package com.margelo.nitro.flyck_telemetry

import com.margelo.nitro.flyck.FlyckActivity
import android.os.Bundle
import com.margelo.nitro.flyck.FlyckActivityListener

/**
 * Starts native crash reporting again for an activity; `TelemetryInitProvider` starts it first.
 * Moves a live development GPU observation to the new activity's window.
 */
class TelemetryActivityListener : FlyckActivityListener {
  override fun onCreate(activity: FlyckActivity, savedInstanceState: Bundle?) {
    TelemetrySentry.start(activity)
    // perf — begin
    HybridRouterTelemetry.attachGpu(activity.window)
    // perf — end
  }

  // perf — begin
  override fun onDestroy(activity: FlyckActivity) {
    HybridRouterTelemetry.detachGpu(activity.window)
  }
  // perf — end
}

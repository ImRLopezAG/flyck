package com.margelo.nitro.flyck_telemetry

import com.margelo.nitro.flyck.FlyckActivity
import android.os.Bundle
import com.margelo.nitro.flyck.FlyckActivityListener

/** Starts native crash reporting again for an activity; `TelemetryInitProvider` starts it first. */
class TelemetryActivityListener : FlyckActivityListener {
  override fun onCreate(activity: FlyckActivity, savedInstanceState: Bundle?) {
    TelemetrySentry.start(activity)
  }
}

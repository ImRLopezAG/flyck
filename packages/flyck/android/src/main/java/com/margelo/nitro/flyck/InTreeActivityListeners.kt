package com.margelo.nitro.flyck

import android.content.Intent
import android.os.Bundle

// telemetry-adapters — begin
/** Starts native crash reporting again for an activity; `TelemetryInitProvider` starts it first. */
class TelemetryActivityListener : FlyckActivityListener {
  override fun onCreate(activity: FlyckActivity, savedInstanceState: Bundle?) {
    TelemetrySentry.start(activity)
  }
}
// telemetry-adapters — end

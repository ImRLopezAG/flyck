package com.margelo.nitro.flyck

import android.content.Intent
import android.os.Bundle

/**
 * Hooks a package into `FlyckActivity`'s events without the app changing it. A package declares
 * its listeners in its `flyck-module.json`, and `flyck setup` lists them in the app's generated
 * `FlyckSubscribers.kt`. Each listener is created once and called on the main thread; every
 * method has a default that does nothing. Native crash reporting starts earlier than any of
 * these, in `TelemetryInitProvider`, before an activity or headless JavaScript can load a bundle.
 */
interface FlyckActivityListener {
  /** The activity is created, before Nitro UI starts the app and before the launch intent is routed. */
  fun onCreate(activity: FlyckActivity, savedInstanceState: Bundle?) {}

  /**
   * An intent the activity was launched with or received through `onNewIntent`, before the core
   * routes it. Returns whether this listener consumed it, so the router does not route it.
   */
  fun onIntent(activity: FlyckActivity, intent: Intent): Boolean = false

  /** An intent through `onNewIntent`, after it was routed or consumed. */
  fun onNewIntent(activity: FlyckActivity, intent: Intent) {}

  fun onResume(activity: FlyckActivity) {}

  fun onPause(activity: FlyckActivity) {}

  fun onTopResumedActivityChanged(activity: FlyckActivity, isTopResumedActivity: Boolean) {}

  fun onDestroy(activity: FlyckActivity) {}
}

/** What the app's generated `FlyckSubscribers` object provides: the installed packages' listeners. */
interface FlyckSubscriberList {
  val activityListeners: List<FlyckActivityListener>
}

/**
 * Finds the app's generated subscriber list by name, so the core needs no reference to the app
 * module. `flyck setup` always writes the object, even with no listeners, so a missing one means
 * setup never ran: start-up fails in every build type rather than run without the installed
 * packages' hooks, such as the biometric cover over recent-apps snapshots.
 */
object FlyckSubscriberRegistry {
  /** The class `flyck setup` generates; consumer-rules.pro keeps it in release builds. */
  const val GENERATED_CLASS = "dev.flyck.generated.FlyckSubscribers"

  val activityListeners: List<FlyckActivityListener> by lazy {
    try {
      val list = Class.forName(GENERATED_CLASS).getField("INSTANCE").get(null) as FlyckSubscriberList
      list.activityListeners
    } catch (error: ReflectiveOperationException) {
      throw IllegalStateException("No $GENERATED_CLASS in the app; run `flyck setup`.", error)
    }
  }
}

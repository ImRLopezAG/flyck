package com.margelo.nitro.flyck

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.util.Log

// Running JavaScript with no Activity, which silent pushes and `@flyck/tasks`'s background work
// share; the network monitor reads the application context it records.

internal const val BACKGROUND_TAG = "FlyckBackground"

/**
 * Runs background work on the process's JavaScript runtime, from any thread: it posts to the
 * main Looper, starts the bundled JavaScript in Release when no Activity has, and in Debug runs
 * only when a dev runtime is alive, logging why it skipped otherwise. On stock Nitro UI, which
 * runs JavaScript only inside its Activity, it always skips.
 */
object HeadlessJs {
  private val main = Handler(Looper.getMainLooper())

  /** Records the process's context before JavaScript runs, so modules work with no Activity. */
  fun prepare(context: Context) {
    AppContext.value = context.applicationContext
  }

  /** Calls [work] on the main Looper with JavaScript running, or [skipped] when none can run. */
  fun run(context: Context, label: String, work: () -> Unit, skipped: () -> Unit = {}) {
    val app = context.applicationContext
    prepare(app)
    main.post {
      val runtime =
        try {
          PatchedNitroUi.obtainRuntime(app)
        } catch (error: Exception) {
          Log.e(BACKGROUND_TAG, "Could not start JavaScript for $label.", error)
          null
        }
      if (runtime == null) {
        Log.i(BACKGROUND_TAG, "Skipped $label: no JavaScript runtime is available.")
        skipped()
      } else {
        work()
      }
    }
  }
}

/** The application context, set before any JavaScript runs, by an Activity or by headless work. */
internal object AppContext {
  @Volatile private var context: Context? = null

  var value: Context
    get() = checkNotNull(context) { "flyck: no application context yet." }
    set(value) {
      context = value
    }
}

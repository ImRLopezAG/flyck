package com.margelo.nitro.nitrorouter

import android.content.res.Configuration
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.view.View
import android.view.ViewTreeObserver
import androidx.fragment.app.FragmentActivity
import com.margelo.nitro.renderer.ActivityAttachment
import com.margelo.nitro.renderer.AndroidHost

/**
 * Keeps a light/dark switch to one frame. The switch recreates the Activity in the same window,
 * and the native top bar and controls take the new scheme as the views move in, while JavaScript
 * hears of it only then and repaints the screens a few frames later. Until JavaScript applies the
 * new scheme, the window does not draw, so it keeps showing the old scheme whole and then shows
 * the new one whole. A cap lets it draw anyway if JavaScript never answers.
 */
internal object SchemeSwitchHold : ActivityAttachment {
  private const val MAX_HOLD_MS = 500L
  private val main = Handler(Looper.getMainLooper())
  private var hold: Hold? = null

  fun install() = AndroidHost.register(this)

  override fun onActivityAttached(activity: FragmentActivity) {
    // A switch while the app runs. A cold start holds only when the app forces the opposite of the
    // system's scheme: seeding the palette sets an applied scheme before Android recreates the
    // Activity for it, so that first window waits, briefly and under the same cap, for JavaScript.
    val applied = ControlTheme.applied ?: return
    val night = activity.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK
    val dark = night == Configuration.UI_MODE_NIGHT_YES
    if (dark == applied) return
    release("replaced")
    hold = Hold(activity.window.decorView, dark).also { it.start() }
  }

  override fun onActivityDetached() = release("detached")

  /** JavaScript applied `dark`; the window draws once the work queued with it has run. */
  fun schemeApplied(dark: Boolean) {
    val current = hold ?: return
    if (current.dark != dark) return
    // Posted, so the restyles queued with the scheme and the screens' new colours land first.
    main.post { if (hold === current) release("applied") }
  }

  private fun release(reason: String) {
    val current = hold ?: return
    hold = null
    current.stop(reason)
  }

  private class Hold(private val decor: View, val dark: Boolean) : ViewTreeObserver.OnPreDrawListener {
    private val started = SystemClock.uptimeMillis()
    private val cap = Runnable { release("timed out") }

    fun start() {
      decor.viewTreeObserver.addOnPreDrawListener(this)
      main.postDelayed(cap, MAX_HOLD_MS)
    }

    fun stop(reason: String) {
      main.removeCallbacks(cap)
      decor.viewTreeObserver.removeOnPreDrawListener(this)
      decor.invalidate()
      android.util.Log.d(
        "NitroRouter",
        "scheme switch: held ${if (dark) "dark" else "light"} window ${SystemClock.uptimeMillis() - started} ms, $reason",
      )
    }

    override fun onPreDraw(): Boolean = false
  }
}

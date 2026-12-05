package com.margelo.nitro.nitrorouter

import android.graphics.PixelFormat
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.HapticFeedbackConstants
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import com.google.android.material.snackbar.BaseTransientBottomBar
import com.google.android.material.snackbar.Snackbar
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callAndForget
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.HybridViewController
import com.margelo.nitro.renderer.HybridViewControllerSpec

/**
 * Each toast position's React root in a window attached to the activity. The window is as tall
 * as the toasts and lets touches outside it through, and it is added again each time it shows,
 * so it sits above a sheet or dialog opened since. Also the Snackbar, haptics and announcements.
 */
class HybridToastOverlay : HybridToastOverlaySpec() {
  private val main = Handler(Looper.getMainLooper())
  private val views = mutableMapOf<String, View>()
  private val heights = mutableMapOf<String, Int>()

  override val fillsScreen: Boolean = false

  private fun onMain(block: () -> Unit) {
    if (Looper.myLooper() == Looper.getMainLooper()) block() else main.post(block)
  }

  private fun params(position: String, view: View): WindowManager.LayoutParams {
    val activity = AndroidHost.activity
    val insets =
      ViewCompat.getRootWindowInsets(activity.window.decorView)?.getInsets(WindowInsetsCompat.Type.systemBars())
    return WindowManager.LayoutParams(
      ViewGroup.LayoutParams.MATCH_PARENT,
      heights[position] ?: 1,
      WindowManager.LayoutParams.TYPE_APPLICATION,
      WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL,
      PixelFormat.TRANSLUCENT,
    ).apply {
      // An application window takes the activity's token; the decor view's token is only for its sub-windows.
      token = activity.window.attributes.token
      gravity =
        when (position) {
          "bottom" -> Gravity.BOTTOM
          "center" -> Gravity.CENTER_VERTICAL
          else -> Gravity.TOP
        }
      y =
        when (position) {
          "bottom" -> insets?.bottom ?: 0
          "top" -> insets?.top ?: 0
          else -> 0
        }
      title = "nitro-router toasts ($position)"
      view.layoutParams = this
    }
  }

  override fun show(position: String, controller: HybridViewControllerSpec) {
    val view = (controller as? HybridViewController)?.rootState?.view ?: throw Error("The toast overlay needs a Nitro UI view controller.")
    onMain {
      val manager = AndroidHost.activity.windowManager
      if (view.isAttachedToWindow) manager.removeViewImmediate(view)
      manager.addView(view, params(position, view))
      views[position] = view
    }
  }

  override fun setContentHeight(position: String, height: Double) {
    onMain {
      val density = AndroidHost.context.resources.displayMetrics.density
      heights[position] = maxOf(1, (height * density).toInt())
      val view = views[position] ?: return@onMain
      if (view.isAttachedToWindow) AndroidHost.activity.windowManager.updateViewLayout(view, params(position, view))
    }
  }

  override fun hide(position: String) {
    onMain {
      val view = views.remove(position) ?: return@onMain
      if (view.isAttachedToWindow) AndroidHost.activity.windowManager.removeViewImmediate(view)
    }
  }

  override fun showSnackbar(
    request: SnackbarRequest,
    onAction: Callback<() -> Unit>,
    onDismiss: Callback<() -> Unit>,
  ): SnackbarHandle? {
    var snackbar: Snackbar? = null
    onMain {
      val root = AndroidHost.activity.findViewById<View>(android.R.id.content)
      val duration = if (request.durationMs < 0) Snackbar.LENGTH_INDEFINITE else request.durationMs.toInt()
      val bar = Snackbar.make(root, request.text, duration)
      request.backgroundColor?.let { bar.setBackgroundTint(rgba(it)) }
      request.textColor?.let { bar.setTextColor(rgba(it)) }
      request.actionColor?.let { bar.setActionTextColor(rgba(it)) }
      request.actionLabel?.let { label -> bar.setAction(label) { onAction.callAndForget() } }
      bar.addCallback(
        object : BaseTransientBottomBar.BaseCallback<Snackbar>() {
          override fun onDismissed(transientBottomBar: Snackbar?, event: Int) {
            onDismiss.callAndForget()
          }
        },
      )
      bar.show()
      snackbar = bar
    }
    val dismiss: Callback<() -> Unit> =
      Callback.native {
        onMain { snackbar?.dismiss() }
        Unit
      }
    return SnackbarHandle(dismiss)
  }

  override fun playHaptic(kind: String) {
    onMain {
      val constant =
        when {
          Build.VERSION.SDK_INT < 30 -> HapticFeedbackConstants.KEYBOARD_TAP
          kind == "success" -> HapticFeedbackConstants.CONFIRM
          else -> HapticFeedbackConstants.REJECT
        }
      AndroidHost.activity.window.decorView.performHapticFeedback(constant)
    }
  }

  override fun announce(text: String) {
    onMain {
      @Suppress("DEPRECATION")
      AndroidHost.activity.window.decorView.announceForAccessibility(text)
    }
  }

  /** 0xRRGGBBAA, as Nitro passes colours, to Android's 0xAARRGGBB. */
  private fun rgba(value: Double): Int {
    val color = value.toLong()
    return (((color and 0xff) shl 24) or (color shr 8)).toInt()
  }

  companion object : HybridToastOverlaySpec.Companion {
    override fun constructor() = HybridToastOverlay()
  }
}

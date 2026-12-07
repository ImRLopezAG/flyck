package com.margelo.nitro.flyck_ui

import com.margelo.nitro.flyck.*

import android.graphics.PixelFormat
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.HapticFeedbackConstants
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.widget.FrameLayout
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
      WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
        WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL or
        // biometric — begin
        // Like the activity, kept out of the app switcher and screenshots while the lock is on.
        (if (PrivacyShield.enabled) WindowManager.LayoutParams.FLAG_SECURE else 0),
        // biometric — end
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
      title = "flyck toasts ($position)"
      view.layoutParams = this
    }
  }

  override fun show(position: String, controller: HybridViewControllerSpec) {
    val root = (controller as? HybridViewController)?.rootState?.view ?: throw Error("The toast overlay needs a Nitro UI view controller.")
    onMain {
      val manager = AndroidHost.activity.windowManager
      val view = frame(root)
      if (view.isAttachedToWindow) manager.removeViewImmediate(view)
      manager.addView(view, params(position, view))
      views[position] = view
      // biometric — begin
      // A toast added while locked would sit above the lock cover; the cover goes back on top.
      LockCover.raise()
      PrivacyShield.raiseSwitcherCover()
      // biometric — end
    }
  }

  /**
   * The window's content: the React root laid out at the screen's height, so the toasts measure
   * at their natural size, inside a frame the window clips to the toasts' height. Laid out at the
   * window's own height, the root would squeeze the toasts to nothing before they are measured.
   */
  private fun frame(root: View): View {
    (root.parent as? FrameLayout)?.let { return it }
    val screenHeight = AndroidHost.activity.window.decorView.height.takeIf { it > 0 }
      ?: AndroidHost.context.resources.displayMetrics.heightPixels
    return FrameLayout(AndroidHost.context).apply {
      addView(root, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, screenHeight))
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
      // Built from the app's palette, so the bar takes the seeded inverse roles of the scheme shown.
      val bar = Snackbar.make(controlContext(root), root, request.text, duration)
      val palette = controlContext(root)
      bar.setBackgroundTint(request.backgroundColor?.let(::rgba)
        ?: themeColor(palette, com.google.android.material.R.attr.colorSurfaceInverse))
      bar.setTextColor(request.textColor?.let(::rgba)
        ?: themeColor(palette, com.google.android.material.R.attr.colorOnSurfaceInverse))
      bar.setActionTextColor(request.actionColor?.let(::rgba)
        ?: themeColor(palette, com.google.android.material.R.attr.colorPrimaryInverse))
      // Above a floating action button on screen, as Material places snackbars, or else above the
      // bottom navigation and the accessory that sits on it.
      (findFab(root) ?: findBottomChrome(root))?.let { bar.anchorView = it }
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

  // Android's window is sized to the toasts and placed above the system bars natively.
  override fun bottomObstruction(): Double = 0.0

  override fun announce(text: String) {
    onMain {
      @Suppress("DEPRECATION")
      AndroidHost.activity.window.decorView.announceForAccessibility(text)
    }
  }

  /** The first visible floating action button in `view`, which a snackbar rises above. */
  private fun findFab(view: View): View? {
    if (!view.isShown) return null
    if (view is com.google.android.material.floatingactionbutton.FloatingActionButton ||
      view is com.google.android.material.floatingactionbutton.ExtendedFloatingActionButton) return view
    if (view is android.view.ViewGroup) {
      for (index in view.childCount - 1 downTo 0) findFab(view.getChildAt(index))?.let { return it }
    }
    return null
  }

  /** The shown bottom navigation, or the shown accessory directly above it in the same column. */
  private fun findBottomChrome(view: View): View? {
    if (!view.isShown) return null
    if (view is com.google.android.material.navigation.NavigationBarView) {
      val column = view.parent as? android.widget.LinearLayout ?: return view
      val index = column.indexOfChild(view)
      val above = if (index > 0) column.getChildAt(index - 1) else null
      val fixed = (above?.layoutParams as? android.widget.LinearLayout.LayoutParams)?.weight == 0f
      return if (above != null && fixed && above.isShown && above.height > 0) above else view
    }
    if (view is android.view.ViewGroup) {
      for (index in view.childCount - 1 downTo 0) findBottomChrome(view.getChildAt(index))?.let { return it }
    }
    return null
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

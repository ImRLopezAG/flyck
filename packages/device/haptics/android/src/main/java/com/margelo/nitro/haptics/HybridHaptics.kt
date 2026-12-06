package com.margelo.nitro.haptics

import android.os.Build
import android.os.Handler
import android.os.Looper
import android.view.HapticFeedbackConstants
import com.margelo.nitro.renderer.AndroidHost

/**
 * System haptics through `View.performHapticFeedback`, which honours the user's touch feedback
 * setting and needs no `VIBRATE` permission. Newer constants are used where the system has them.
 */
class HybridHaptics : HybridHapticsSpec() {
  private val handler = Handler(Looper.getMainLooper())

  private fun perform(constant: Int) {
    val run = Runnable {
      val view = runCatching { AndroidHost.activity.window.decorView }.getOrNull() ?: return@Runnable
      view.performHapticFeedback(constant)
    }
    if (Looper.myLooper() == Looper.getMainLooper()) run.run() else handler.post(run)
  }

  override fun impact(style: HapticImpactStyle) {
    perform(
      when (style) {
        HapticImpactStyle.LIGHT -> if (Build.VERSION.SDK_INT >= 27) HapticFeedbackConstants.CLOCK_TICK else HapticFeedbackConstants.VIRTUAL_KEY
        HapticImpactStyle.MEDIUM -> HapticFeedbackConstants.CONTEXT_CLICK
        HapticImpactStyle.HEAVY -> HapticFeedbackConstants.LONG_PRESS
        HapticImpactStyle.SOFT -> if (Build.VERSION.SDK_INT >= 34) HapticFeedbackConstants.SEGMENT_FREQUENT_TICK else HapticFeedbackConstants.CLOCK_TICK
        HapticImpactStyle.RIGID -> if (Build.VERSION.SDK_INT >= 30) HapticFeedbackConstants.GESTURE_END else HapticFeedbackConstants.KEYBOARD_TAP
      }
    )
  }

  override fun notify(type: HapticNotifyType) {
    val confirm = if (Build.VERSION.SDK_INT >= 30) HapticFeedbackConstants.CONFIRM else HapticFeedbackConstants.LONG_PRESS
    val reject = if (Build.VERSION.SDK_INT >= 30) HapticFeedbackConstants.REJECT else HapticFeedbackConstants.LONG_PRESS
    perform(
      when (type) {
        HapticNotifyType.SUCCESS -> confirm
        HapticNotifyType.WARNING -> if (Build.VERSION.SDK_INT >= 30) HapticFeedbackConstants.GESTURE_START else HapticFeedbackConstants.LONG_PRESS
        HapticNotifyType.ERROR -> reject
      }
    )
  }

  override fun selection() {
    perform(
      if (Build.VERSION.SDK_INT >= 34) HapticFeedbackConstants.SEGMENT_TICK
      else if (Build.VERSION.SDK_INT >= 27) HapticFeedbackConstants.CLOCK_TICK
      else HapticFeedbackConstants.KEYBOARD_TAP
    )
  }

  companion object : HybridHapticsSpec.Companion {
    override fun constructor() = HybridHaptics()
  }
}

package com.margelo.nitro.flyck

import android.app.Activity
import android.app.Application
import android.os.Build
import android.os.Bundle
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callAndForget
import com.margelo.nitro.renderer.AndroidHost
import java.util.function.Consumer

/**
 * Reports captures through the callbacks Android 14 (screenshots) and 15 (recordings) offer. A
 * callback belongs to one activity, so it follows the started activity: registered when one
 * starts, dropped when it stops. Both need a permission the library manifest declares.
 */
internal object CaptureStore {
  private val listeners = linkedMapOf<Int, (CaptureEvent) -> Unit>()
  private var nextId = 0
  private var started = false
  @Volatile private var recording = false

  private class Registration(val activity: Activity, val screenshot: Any?, val recording: Any?)

  private val registrations = mutableMapOf<Activity, Registration>()

  private fun emit(event: CaptureEvent) {
    val receivers = synchronized(this) { listeners.values.toList() }
    for (receiver in receivers) receiver(event)
  }

  private fun register(activity: Activity) {
    if (registrations.containsKey(activity)) return
    var screenshot: Any? = null
    var recordingCallback: Any? = null
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
        val callback = Activity.ScreenCaptureCallback { emit(CaptureEvent(CaptureKind.SCREENSHOT, true)) }
        activity.registerScreenCaptureCallback(activity.mainExecutor, callback)
        screenshot = callback
      }
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.VANILLA_ICE_CREAM) {
        val callback =
          Consumer<Int> { state ->
            val active = state == android.view.WindowManager.SCREEN_RECORDING_STATE_VISIBLE
            recording = active
            emit(CaptureEvent(CaptureKind.RECORDING, active))
          }
        // Registering returns the current state without calling back, so it is published here:
        // a recording that was already running reaches listeners that joined after it started.
        val initial = activity.windowManager.addScreenRecordingCallback(activity.mainExecutor, callback)
        val active = initial == android.view.WindowManager.SCREEN_RECORDING_STATE_VISIBLE
        recordingCallback = callback
        if (active != recording) {
          recording = active
          emit(CaptureEvent(CaptureKind.RECORDING, active))
        }
      }
    } catch (error: SecurityException) {
      // The permission is missing from a manifest that overrode the library's.
    }
    registrations[activity] = Registration(activity, screenshot, recordingCallback)
  }

  private fun unregister(activity: Activity) {
    val registration = registrations.remove(activity) ?: return
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
        (registration.screenshot as? Activity.ScreenCaptureCallback)?.let(activity::unregisterScreenCaptureCallback)
      }
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.VANILLA_ICE_CREAM) {
        @Suppress("UNCHECKED_CAST")
        (registration.recording as? Consumer<Int>)?.let(activity.windowManager::removeScreenRecordingCallback)
      }
    } catch (error: Exception) {
      // The activity is going away.
    }
    recording = false
  }

  private val lifecycle =
    object : Application.ActivityLifecycleCallbacks {
      override fun onActivityStarted(activity: Activity) {
        if (synchronized(this@CaptureStore) { listeners.isNotEmpty() }) register(activity)
      }

      override fun onActivityStopped(activity: Activity) = unregister(activity)

      override fun onActivityCreated(activity: Activity, savedInstanceState: Bundle?) = Unit

      override fun onActivityResumed(activity: Activity) = Unit

      override fun onActivityPaused(activity: Activity) = Unit

      override fun onActivitySaveInstanceState(activity: Activity, outState: Bundle) = Unit

      override fun onActivityDestroyed(activity: Activity) = Unit
    }

  fun isRecording(): Boolean = recording

  fun canDetectRecording(): Boolean = Build.VERSION.SDK_INT >= Build.VERSION_CODES.VANILLA_ICE_CREAM

  fun add(listener: (CaptureEvent) -> Unit): Int {
    val id: Int
    synchronized(this) {
      id = nextId++
      listeners[id] = listener
    }
    val application = AndroidHost.context.applicationContext as Application
    if (!started) {
      started = true
      application.registerActivityLifecycleCallbacks(lifecycle)
    }
    try {
      register(AndroidHost.activity)
    } catch (error: Exception) {
      // No activity yet: the first one to start registers.
    }
    return id
  }

  fun remove(id: Int) {
    val none: Boolean
    synchronized(this) {
      listeners.remove(id)
      none = listeners.isEmpty()
    }
    if (none) for (activity in registrations.keys.toList()) unregister(activity)
  }
}

class HybridScreenSecurity : HybridScreenSecuritySpec() {
  /** `FLAG_SECURE` is honoured on every supported version, so a request to block is in effect. */
  override fun setSecure(blockCapture: Boolean, hideSwitcher: Boolean): Boolean {
    PrivacyShield.setScreen(blockCapture, hideSwitcher)
    return blockCapture
  }

  override fun isRecording(): Boolean = CaptureStore.isRecording()

  override fun canDetectRecording(): Boolean = CaptureStore.canDetectRecording()

  override fun addCaptureListener(listener: Callback<(event: CaptureEvent) -> Unit>): CaptureSubscription {
    val id = CaptureStore.add { event -> listener.callAndForget(event) }
    // Also removed when this runtime closes, so a reload leaves no listener behind.
    val dispose = RuntimeListeners.add { CaptureStore.remove(id) }
    val remove: Callback<() -> Unit> =
      Callback.native {
        dispose()
        Unit
      }
    return CaptureSubscription(remove)
  }

  companion object : HybridScreenSecuritySpec.Companion {
    override fun constructor() = HybridScreenSecurity()
  }
}

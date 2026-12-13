package com.margelo.nitro.flyck_telemetry

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.os.Handler
import android.os.Looper
import android.os.Process
import android.os.SystemClock
import android.view.Choreographer
// perf — begin
import android.hardware.display.DisplayManager
import android.system.Os
import android.system.OsConstants
import android.view.Display
import java.io.File
// perf — end
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callAndForget
import com.margelo.nitro.renderer.AndroidHost

/** Native clock and reconnect events, instantiated only for enabled telemetry. */
class HybridRouterTelemetry : HybridRouterTelemetrySpec() {
  private var networkCallback: ConnectivityManager.NetworkCallback? = null
  private var manager: ConnectivityManager? = null
  // perf — begin
  private var displayCallbacks: DisplayCallbacks? = null
  private var releaseDisplayCallbacks: (() -> Unit)? = null
  // perf — end

  override fun setConsent(consent: Boolean) { TelemetrySentry.setConsent(AndroidHost.context.applicationContext, consent) }

  override fun captureEnvelope(envelope: String) { TelemetrySentry.capture(envelope) }
  override fun addBreadcrumb(breadcrumb: String) { TelemetrySentry.breadcrumb(breadcrumb) }

  override fun firstDraw(callback: Callback<(Double, Double) -> Unit>) {
    if (drawn) return
    drawn = true
    val start = System.currentTimeMillis() - (SystemClock.elapsedRealtime() - Process.getStartElapsedRealtime())
    Handler(Looper.getMainLooper()).post {
      Choreographer.getInstance().postFrameCallback {
        Choreographer.getInstance().postFrameCallback {
          callback.callAndForget(System.currentTimeMillis().toDouble(), start.toDouble())
        }
      }
    }
  }

  override fun observeConnectivity(callback: Callback<(Boolean) -> Unit>) {
    val context = AndroidHost.context.applicationContext
    val connectivity = context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
    manager = connectivity
    fun online(): Boolean {
      val capabilities = connectivity.getNetworkCapabilities(connectivity.activeNetwork) ?: return false
      return capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) &&
        capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)
    }
    val listener = object : ConnectivityManager.NetworkCallback() {
      override fun onAvailable(network: Network) { callback.callAndForget(online()) }
      override fun onLost(network: Network) { callback.callAndForget(online()) }
      override fun onCapabilitiesChanged(network: Network, capabilities: NetworkCapabilities) { callback.callAndForget(online()) }
    }
    // Apps without ACCESS_NETWORK_STATE can still provide their monitor through setOnline.
    try {
      callback.callAndForget(online())
      connectivity.registerDefaultNetworkCallback(listener)
      networkCallback = listener
      // The system keeps the callback until it is unregistered, past this runtime's close.
      com.margelo.nitro.flyck.RuntimeListeners.add {
        runCatching { connectivity.unregisterNetworkCallback(listener) }
        if (networkCallback === listener) networkCallback = null
      }
    } catch (_: SecurityException) { callback.callAndForget(false) }
  }

  // perf — begin
  override fun observeDisplayCallbacks(windowMs: Double, callback: Callback<(window: DisplayCallbackWindow) -> Unit>) {
    val window = (if (windowMs.isFinite()) windowMs else 1000.0).coerceIn(250.0, 10_000.0)
    val refresh = runCatching {
      val displays = AndroidHost.context.applicationContext.getSystemService(Context.DISPLAY_SERVICE) as DisplayManager
      displays.getDisplay(Display.DEFAULT_DISPLAY)?.refreshRate
    }.getOrNull()?.takeIf { it > 0f } ?: 60f
    main.post {
      stopOnMain()
      val callbacks = DisplayCallbacks((window * 1_000_000).toLong(), 1_000_000_000.0 / refresh) { callback.callAndForget(it) }
      displayCallbacks = callbacks
      callbacks.start()
      // The callback can't be called once this runtime closes; stop with it.
      releaseDisplayCallbacks = com.margelo.nitro.flyck.RuntimeListeners.add {
        main.post {
          callbacks.stop()
          if (displayCallbacks === callbacks) {
            displayCallbacks = null
            releaseDisplayCallbacks = null
          }
        }
      }
    }
  }

  override fun stopDisplayCallbacks() {
    main.post { stopOnMain() }
  }

  private fun stopOnMain() {
    displayCallbacks?.stop()
    displayCallbacks = null
    val release = releaseDisplayCallbacks
    releaseDisplayCallbacks = null
    release?.invoke()
  }

  override fun processMemory(): ProcessMemory? {
    // statm's second field is resident pages; cheaper than Debug.getMemoryInfo, which walks smaps.
    val resident = runCatching { File("/proc/self/statm").readText().trim().split(' ')[1].toLong() }.getOrNull() ?: return null
    val page = runCatching { Os.sysconf(OsConstants._SC_PAGESIZE) }.getOrNull()?.takeIf { it > 0 } ?: return null
    return ProcessMemory((resident * page).toDouble(), ProcessMemoryMeasure.RESIDENTSETSIZE)
  }
  // perf — end

  companion object : HybridRouterTelemetrySpec.Companion {
    // perf — begin
    private val main = Handler(Looper.getMainLooper())
    // perf — end
    private var drawn = false

    override fun constructor() = HybridRouterTelemetry()
  }
}

// perf — begin
/** Aggregates intervals between consecutive Choreographer vsync timestamps into bounded windows. Main thread only. */
private class DisplayCallbacks(
  private val windowNanos: Long,
  private val expectedNanos: Double,
  private val report: (DisplayCallbackWindow) -> Unit,
) : Choreographer.FrameCallback {
  private var running = false
  private var start = -1L
  private var last = -1L
  private var count = 0
  private var total = 0L
  private var longest = 0L
  private var late = 0

  fun start() {
    if (running) return
    running = true
    Choreographer.getInstance().postFrameCallback(this)
  }

  fun stop() {
    if (!running) return
    running = false
    Choreographer.getInstance().removeFrameCallback(this)
  }

  override fun doFrame(frameTimeNanos: Long) {
    if (!running) return
    if (last >= 0) {
      val interval = frameTimeNanos - last
      count++
      total += interval
      longest = maxOf(longest, interval)
      if (interval > expectedNanos * 1.5) late++
    } else {
      start = frameTimeNanos
    }
    last = frameTimeNanos
    if (count > 0 && frameTimeNanos - start >= windowNanos) {
      report(
        DisplayCallbackWindow(
          (frameTimeNanos - start) / 1e6,
          count.toDouble(),
          expectedNanos / 1e6,
          total.toDouble() / count / 1e6,
          longest / 1e6,
          late.toDouble(),
        ),
      )
      start = frameTimeNanos
      count = 0
      total = 0
      longest = 0
      late = 0
    }
    Choreographer.getInstance().postFrameCallback(this)
  }
}
// perf — end

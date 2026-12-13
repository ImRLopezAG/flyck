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
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callAndForget
import com.margelo.nitro.renderer.AndroidHost

/** Native clock and reconnect events, instantiated only for enabled telemetry. */
class HybridRouterTelemetry : HybridRouterTelemetrySpec() {
  private var networkCallback: ConnectivityManager.NetworkCallback? = null
  private var manager: ConnectivityManager? = null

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

  companion object : HybridRouterTelemetrySpec.Companion {
    private var drawn = false

    override fun constructor() = HybridRouterTelemetry()
  }
}

package com.margelo.nitro.flyck

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.util.Log
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callAndForget

/** Watches the default network with one `ConnectivityManager` callback for the app's lifetime. */
internal object NetworkStore {
  private val listeners = linkedMapOf<Int, (NetworkInfo) -> Unit>()
  private var current = NetworkInfo(true, NetworkType.OTHER, false)
  private var nextId = 0
  private var started = false

  private fun describe(capabilities: NetworkCapabilities?): NetworkInfo {
    if (capabilities == null || !capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)) {
      return NetworkInfo(false, NetworkType.NONE, false)
    }
    val type =
      when {
        capabilities.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) -> NetworkType.WIFI
        capabilities.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) -> NetworkType.CELLULAR
        capabilities.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) -> NetworkType.ETHERNET
        else -> NetworkType.OTHER
      }
    // A network the system has not validated yet is not reported as reachable.
    val reachable = capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)
    val expensive = !capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED)
    return NetworkInfo(reachable, if (reachable) type else NetworkType.NONE, expensive)
  }

  private fun update(next: NetworkInfo) {
    val receivers: List<(NetworkInfo) -> Unit>
    synchronized(this) {
      if (
        current.isConnected == next.isConnected &&
          current.type == next.type &&
          current.isExpensive == next.isExpensive
      ) {
        return
      }
      current = next
      receivers = listeners.values.toList()
    }
    for (receiver in receivers) receiver(next)
  }

  /**
   * Registers the default-network callback once, with the application context recorded by
   * `HeadlessJs.prepare` (so a cold headless launch with no Activity works), and seeds the state
   * from the active network. Retried on the next call when registration fails.
   */
  @Synchronized
  fun start() {
    if (started) return
    val manager = AppContext.value.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
    current = describe(manager.getNetworkCapabilities(manager.activeNetwork))
    manager.registerDefaultNetworkCallback(
      object : ConnectivityManager.NetworkCallback() {
        override fun onCapabilitiesChanged(network: Network, capabilities: NetworkCapabilities) {
          update(describe(capabilities))
        }

        override fun onLost(network: Network) {
          update(NetworkInfo(false, NetworkType.NONE, false))
        }
      }
    )
    started = true
  }

  @Synchronized fun state(): NetworkInfo = current

  @Synchronized
  fun add(listener: (NetworkInfo) -> Unit): Int {
    val id = nextId++
    listeners[id] = listener
    return id
  }

  @Synchronized
  fun remove(id: Int) {
    listeners.remove(id)
  }
}

class HybridNetworkMonitor : HybridNetworkMonitorSpec() {
  init {
    try {
      NetworkStore.start()
    } catch (error: Exception) {
      Log.w(BACKGROUND_TAG, "Network monitoring could not start yet; retrying on next use.", error)
    }
  }

  override fun getState(): NetworkInfo {
    NetworkStore.start()
    return NetworkStore.state()
  }

  override fun addListener(listener: Callback<(info: NetworkInfo) -> Unit>): NetworkSubscription {
    NetworkStore.start()
    val id = NetworkStore.add { info -> listener.callAndForget(info) }
    // Also removed when this runtime closes, so a reload leaves no listener behind.
    val dispose = RuntimeListeners.add { NetworkStore.remove(id) }
    val remove: Callback<() -> Unit> =
      Callback.native {
        dispose()
        Unit
      }
    return NetworkSubscription(remove)
  }

  companion object : HybridNetworkMonitorSpec.Companion {
    override fun constructor() = HybridNetworkMonitor()
  }
}

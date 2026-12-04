package com.margelo.nitro.nitrorouter

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callAndForget
import com.margelo.nitro.renderer.AndroidHost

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

  @Synchronized
  fun start() {
    if (started) return
    started = true
    val manager = AndroidHost.context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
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
    NetworkStore.start()
  }

  override fun getState(): NetworkInfo = NetworkStore.state()

  override fun addListener(listener: Callback<(info: NetworkInfo) -> Unit>): NetworkSubscription {
    val id = NetworkStore.add { info -> listener.callAndForget(info) }
    val remove: Callback<() -> Unit> =
      Callback.native {
        NetworkStore.remove(id)
        Unit
      }
    return NetworkSubscription(remove)
  }

  companion object : HybridNetworkMonitorSpec.Companion {
    override fun constructor() = HybridNetworkMonitor()
  }
}

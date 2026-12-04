package com.margelo.nitro.nitrorouter

import android.os.Handler
import android.os.Looper
import android.provider.Settings
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callAndForget
import com.margelo.nitro.renderer.AndroidHost

/**
 * Keeps the URLs `NitroRouterActivity` forwards: the launch URL until JavaScript asks for it,
 * and later URLs until a listener receives them.
 */
internal object IncomingUrlStore {
  private val mainHandler = Handler(Looper.getMainLooper())
  private var launchUrl: String? = null
  private var launchTaken = false
  private val queued = mutableListOf<String>()
  private val listeners = linkedMapOf<Int, (String) -> Unit>()
  private var nextId = 0

  /**
   * A new activity is starting a new JavaScript runtime: the URL it was opened with, if any, is
   * its launch URL. What the store kept for the closed runtime, its launch URL and listeners,
   * must not be used again.
   */
  @Synchronized
  fun beginLaunch() {
    launchUrl = null
    launchTaken = false
    queued.clear()
    listeners.clear()
  }

  fun receive(url: String) {
    val current: List<(String) -> Unit>
    synchronized(this) {
      // Until JavaScript asks, the first URL is the launch URL, however the system delivered it.
      if (!launchTaken && launchUrl == null) {
        launchUrl = url
        return
      }
      current = listeners.values.toList()
      if (current.isEmpty()) queued.add(url)
    }
    for (listener in current) listener(url)
  }

  @Synchronized
  fun takeInitialUrl(): String? {
    // Kept, so a JavaScript reload in development starts at the launch URL again.
    launchTaken = true
    return launchUrl
  }

  fun add(listener: (String) -> Unit): Int {
    val id: Int
    val pending: List<String>
    synchronized(this) {
      id = nextId++
      listeners[id] = listener
      pending = queued.toList()
      queued.clear()
    }
    // Delivered after `addListener` returns, so JavaScript is not re-entered from its own call.
    if (pending.isNotEmpty()) mainHandler.post { for (url in pending) listener(url) }
    return id
  }

  @Synchronized
  fun remove(id: Int) {
    listeners.remove(id)
  }
}

class HybridIncomingUrls : HybridIncomingUrlsSpec() {
  override fun takeInitialUrl(): String? = IncomingUrlStore.takeInitialUrl()

  override fun addListener(listener: Callback<(url: String) -> Unit>): UrlSubscription {
    val id = IncomingUrlStore.add { url -> listener.callAndForget(url) }
    val remove: Callback<() -> Unit> =
      Callback.native {
        IncomingUrlStore.remove(id)
        Unit
      }
    return UrlSubscription(remove)
  }

  override fun prepareRelaunch(url: String?) {
    IncomingUrlStore.beginLaunch()
    if (url != null) IncomingUrlStore.receive(url)
  }

  /** Android has no reduce-motion switch; "Remove animations" sets the animation scales to 0. */
  override fun isReduceMotionEnabled(): Boolean {
    val resolver = AndroidHost.context.contentResolver
    val animator = Settings.Global.getFloat(resolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f)
    val transition = Settings.Global.getFloat(resolver, Settings.Global.TRANSITION_ANIMATION_SCALE, 1f)
    return animator == 0f || transition == 0f
  }

  companion object : HybridIncomingUrlsSpec.Companion {
    override fun constructor() = HybridIncomingUrls()
  }
}

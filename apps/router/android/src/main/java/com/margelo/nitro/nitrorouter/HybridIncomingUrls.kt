package com.margelo.nitro.nitrorouter

import android.os.Handler
import android.os.Looper
import android.provider.Settings
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callAndForget
import com.margelo.nitro.renderer.AndroidHost

/** Where an incoming URL came from, as `router.openUrl`'s `source`. */
internal enum class IncomingSource(val value: String) {
  LINK("link"),
  SHORTCUT("shortcut"),
}

/**
 * Keeps the URLs `NitroRouterActivity` forwards, with their sources: the launch URL until
 * JavaScript asks for it, and later URLs until a listener receives them.
 */
internal object IncomingUrlStore {
  private val mainHandler = Handler(Looper.getMainLooper())
  private var launchUrl: IncomingUrl? = null
  private var launchTaken = false
  private val queued = mutableListOf<IncomingUrl>()
  private val listeners = linkedMapOf<Int, (IncomingUrl) -> Unit>()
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

  /** `url` is a URL, or an app href for shortcuts. */
  fun receive(url: String, source: IncomingSource = IncomingSource.LINK) {
    val incoming = IncomingUrl(url, source.value)
    val current: List<(IncomingUrl) -> Unit>
    synchronized(this) {
      // Until JavaScript asks, the first URL is the launch URL, however the system delivered it.
      if (!launchTaken && launchUrl == null) {
        launchUrl = incoming
        return
      }
      current = listeners.values.toList()
      if (current.isEmpty()) queued.add(incoming)
    }
    for (listener in current) listener(incoming)
  }

  @Synchronized
  fun takeInitialUrl(): IncomingUrl? {
    // Kept, so a JavaScript reload in development starts at the launch URL again.
    launchTaken = true
    return launchUrl
  }

  fun add(listener: (IncomingUrl) -> Unit): Int {
    val id: Int
    val pending: List<IncomingUrl>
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
  override fun takeInitialUrl(): IncomingUrl? = IncomingUrlStore.takeInitialUrl()

  override fun addListener(listener: Callback<(url: IncomingUrl) -> Unit>): UrlSubscription {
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

package com.margelo.nitro.flyck

import android.os.Handler
import android.os.Looper
import android.provider.Settings
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callAndForget
import com.margelo.nitro.renderer.AndroidHost

/** Where an incoming URL came from, as `router.openUrl`'s `source`. */
enum class IncomingSource(val value: String) {
  LINK("link"),
  SHORTCUT("shortcut"),
  // notifications-routing — begin
  NOTIFICATION("notification"),
  // notifications-routing — end
  // search-indexing — begin
  SEARCH("search"),
  // search-indexing — end
}

/**
 * Keeps the URLs `FlyckActivity` forwards, with their sources, for one window: the launch
 * URL until JavaScript asks for it, and later URLs until a listener receives them. Each window
 * (task) runs its own JavaScript runtime, so each has its own store.
 */
internal class WindowUrlStore {
  private val mainHandler = Handler(Looper.getMainLooper())
  private var launchUrl: IncomingUrl? = null
  private var launchTaken = false
  private val queued = mutableListOf<IncomingUrl>()
  private val listeners = linkedMapOf<Int, (IncomingUrl) -> Unit>()
  private var nextId = 0

  fun receive(incoming: IncomingUrl) {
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

/** The install's random secret, created on first use and kept in the app's own preferences. */
object InstallToken {
  private const val PREFERENCES = "flyck"
  private const val KEY = "install-token"

  @Synchronized
  fun value(context: android.content.Context): String {
    val preferences = context.getSharedPreferences(PREFERENCES, android.content.Context.MODE_PRIVATE)
    preferences.getString(KEY, null)?.let { return it }
    val token = java.util.UUID.randomUUID().toString().replace("-", "")
    preferences.edit().putString(KEY, token).apply()
    return token
  }
}

/** Each window's URL store, by window id (the activity's task id). */
object IncomingUrlStore {
  private val windows = mutableMapOf<String, WindowUrlStore>()

  @Synchronized internal fun of(windowId: String): WindowUrlStore = windows.getOrPut(windowId) { WindowUrlStore() }

  /**
   * A new activity is starting a new JavaScript runtime for the window: the URL it was opened
   * with, if any, is its launch URL. What the store kept for a closed runtime, its launch URL
   * and listeners, must not be used again. Other windows keep theirs.
   */
  @Synchronized
  fun beginLaunch(windowId: String) {
    windows[windowId] = WindowUrlStore()
  }

  /** `url` is a URL, or an app href for shortcuts and new windows. */
  fun receive(windowId: String, url: String, source: IncomingSource = IncomingSource.LINK) =
    of(windowId).receive(IncomingUrl(url, source.value, windowId))
}

class HybridIncomingUrls : HybridIncomingUrlsSpec() {
  /** The window whose runtime created this module, which connected just before it started. */
  private val windowId = AppLifecycleStore.connectingWindowId()

  /** This runtime belongs to one window, so the id JavaScript passes is its own. */
  override fun takeInitialUrl(windowId: String): IncomingUrl? = IncomingUrlStore.of(this.windowId).takeInitialUrl()

  override fun installToken(): String = InstallToken.value(AndroidHost.context)

  override fun addListener(listener: Callback<(url: IncomingUrl) -> Unit>): UrlSubscription {
    val store = IncomingUrlStore.of(windowId)
    val id = store.add { url -> listener.callAndForget(url) }
    // Also removed when this runtime closes, so a reload leaves no listener behind.
    val dispose = RuntimeListeners.add { store.remove(id) }
    val remove: Callback<() -> Unit> =
      Callback.native {
        dispose()
        Unit
      }
    return UrlSubscription(remove)
  }

  override fun prepareRelaunch(url: String?) {
    IncomingUrlStore.beginLaunch(windowId)
    if (url != null) IncomingUrlStore.receive(windowId, url)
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

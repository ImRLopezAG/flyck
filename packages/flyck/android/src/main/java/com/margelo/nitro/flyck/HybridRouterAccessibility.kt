package com.margelo.nitro.flyck

import android.content.ComponentCallbacks
import android.content.Context
import android.content.res.Configuration
import android.database.ContentObserver
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.view.View
import android.view.ViewGroup
import android.view.accessibility.AccessibilityManager
import android.widget.Toolbar
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callAndForget
import com.margelo.nitro.renderer.AndroidHost

/** Watches the accessibility settings Android reports, once for the app's lifetime. */
internal object AccessibilityStore {
  private val listeners = linkedMapOf<Int, (AccessibilityState) -> Unit>()
  private var current = AccessibilityState(false, false, false, 1.0)
  private var nextId = 0
  private var started = false
  private val main = Handler(Looper.getMainLooper())

  private fun read(context: Context): AccessibilityState {
    val manager = context.getSystemService(Context.ACCESSIBILITY_SERVICE) as AccessibilityManager
    // TalkBack is the screen reader that turns touch exploration on.
    val screenReader = manager.isEnabled && manager.isTouchExplorationEnabled
    // "Remove animations" sets the animator duration scale to zero.
    val scale = Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f)
    val configuration = context.resources.configuration
    val bold = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && configuration.fontWeightAdjustment > 0
    return AccessibilityState(screenReader, scale == 0f, bold, configuration.fontScale.toDouble())
  }

  private fun refresh(context: Context) {
    val next = read(context)
    val receivers: List<(AccessibilityState) -> Unit>
    synchronized(this) {
      if (
        current.screenReader == next.screenReader &&
          current.reduceMotion == next.reduceMotion &&
          current.boldText == next.boldText &&
          current.fontScale == next.fontScale
      ) {
        return
      }
      current = next
      receivers = listeners.values.toList()
    }
    for (receiver in receivers) receiver(next)
  }

  /** Registers the observers once, with the application context, and seeds the state. */
  @Synchronized
  fun start() {
    if (started) return
    val context = AndroidHost.context.applicationContext
    current = read(context)
    val manager = context.getSystemService(Context.ACCESSIBILITY_SERVICE) as AccessibilityManager
    manager.addTouchExplorationStateChangeListener { main.post { refresh(context) } }
    manager.addAccessibilityStateChangeListener { main.post { refresh(context) } }
    context.contentResolver.registerContentObserver(
      Settings.Global.getUriFor(Settings.Global.ANIMATOR_DURATION_SCALE),
      false,
      object : ContentObserver(main) {
        override fun onChange(selfChange: Boolean) = refresh(context)
      },
    )
    // Font scale and bold text arrive as a configuration change.
    context.registerComponentCallbacks(
      object : ComponentCallbacks {
        override fun onConfigurationChanged(newConfig: Configuration) = refresh(context)

        override fun onLowMemory() = Unit
      }
    )
    started = true
  }

  @Synchronized fun state(): AccessibilityState = current

  @Synchronized
  fun add(listener: (AccessibilityState) -> Unit): Int {
    val id = nextId++
    listeners[id] = listener
    return id
  }

  @Synchronized
  fun remove(id: Int) {
    listeners.remove(id)
  }
}

class HybridRouterAccessibility : HybridRouterAccessibilitySpec() {
  private val main = Handler(Looper.getMainLooper())

  override fun setElement(view: com.margelo.nitro.renderer.HybridViewSpec, label: String, hint: String, button: Boolean) {
    val element = (view as? com.margelo.nitro.renderer.NativeView)?.nativeState?.view ?: return
    main.post {
      element.contentDescription = label.ifEmpty { null }
      element.importantForAccessibility =
        if (label.isEmpty()) View.IMPORTANT_FOR_ACCESSIBILITY_AUTO else View.IMPORTANT_FOR_ACCESSIBILITY_YES
      element.isFocusable = label.isNotEmpty()
      if (Build.VERSION.SDK_INT >= 28) element.isScreenReaderFocusable = label.isNotEmpty()
      androidx.core.view.ViewCompat.setAccessibilityDelegate(
        element,
        if (label.isEmpty()) null
        else
          object : androidx.core.view.AccessibilityDelegateCompat() {
            override fun onInitializeAccessibilityNodeInfo(
              host: View,
              info: androidx.core.view.accessibility.AccessibilityNodeInfoCompat,
            ) {
              super.onInitializeAccessibilityNodeInfo(host, info)
              if (button) {
                info.className = android.widget.Button::class.java.name
                // Its taps come through gesture recognizers, but TalkBack and test tools look for a clickable node.
                info.isClickable = true
              }
              if (hint.isNotEmpty()) info.hintText = hint
            }
          },
      )
    }
  }

  override fun getState(): AccessibilityState {
    AccessibilityStore.start()
    return AccessibilityStore.state()
  }

  override fun addListener(listener: Callback<(state: AccessibilityState) -> Unit>): AccessibilitySubscription {
    AccessibilityStore.start()
    val id = AccessibilityStore.add { state -> listener.callAndForget(state) }
    // Also removed when this runtime closes, so a reload leaves no listener behind.
    val dispose = RuntimeListeners.add { AccessibilityStore.remove(id) }
    val remove: Callback<() -> Unit> =
      Callback.native {
        dispose()
        Unit
      }
    return AccessibilitySubscription(remove)
  }

  override fun trackedActionTargets(): Double {
    // Views and their bookkeeping live on the main thread.
    if (android.os.Looper.myLooper() == android.os.Looper.getMainLooper()) {
      return trackedAccessibilityTargets().toDouble()
    }
    val result = java.util.concurrent.atomic.AtomicInteger(-1)
    val done = java.util.concurrent.CountDownLatch(1)
    main.post { result.set(trackedAccessibilityTargets()); done.countDown() }
    done.await(2, java.util.concurrent.TimeUnit.SECONDS)
    return result.get().toDouble()
  }

  override fun moveFocus(target: String, announcement: String, custom: Boolean) {
    // The router commits before the fragment transition finishes, so give it time to show.
    main.postDelayed({ focus(target, announcement, custom) }, SCREEN_SETTLE_MS)
  }

  private fun focus(target: String, announcement: String, custom: Boolean) {
    val manager = AndroidHost.context.getSystemService(Context.ACCESSIBILITY_SERVICE) as AccessibilityManager
    if (!manager.isEnabled || !manager.isTouchExplorationEnabled) return
    val root = AndroidHost.activity.window.decorView
    val bar = lastShown(root)
    val barShows = bar != null
    when (target) {
      "header" -> (bar ?: root).focusForAccessibility()
      "firstElement" -> root.findViewById<View>(android.R.id.content)?.focusForAccessibility()
      else -> Unit
    }
    // Focusing the visible header already reads its title.
    val readsTitle = target == "header" && barShows && !custom
    if (announcement.isNotEmpty() && !readsTitle) {
      @Suppress("DEPRECATION") root.announceForAccessibility(announcement)
    }
  }

  /** The navigation bar of the topmost screen: the last shown toolbar in view order. */
  private fun lastShown(view: View): Toolbar? {
    var found: Toolbar? = if (view is Toolbar && view.isShown && view.width > 0) view else null
    if (view is ViewGroup) {
      for (index in 0 until view.childCount) found = lastShown(view.getChildAt(index)) ?: found
    }
    return found
  }

  private fun View.focusForAccessibility() {
    sendAccessibilityEvent(android.view.accessibility.AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED)
    performAccessibilityAction(android.view.accessibility.AccessibilityNodeInfo.ACTION_ACCESSIBILITY_FOCUS, null)
  }

  companion object : HybridRouterAccessibilitySpec.Companion {
    private const val SCREEN_SETTLE_MS = 350L

    override fun constructor() = HybridRouterAccessibility()
  }
}

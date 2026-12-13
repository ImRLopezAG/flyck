package com.margelo.nitro.clipboard

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.view.ViewTreeObserver
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.Promise
import com.margelo.nitro.core.RuntimeResources
import com.margelo.nitro.core.callOnUI
import com.margelo.nitro.renderer.AndroidHost
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * `ClipboardManager`. Android 13 and later show their own preview when text is copied, and the
 * system only lets the focused app read the clipboard, so a read from the background gives no text.
 */
class HybridClipboard : HybridClipboardSpec(), AutoCloseable {
  init {
    // Outside a runtime, as in a unit test, nothing closes it.
    runCatching { RuntimeResources.register(this) }
  }

  /** The runtime that made this object closed: the system clipboard stops holding its listener. */
  override fun close() = release()

  private val manager: ClipboardManager
    get() = AndroidHost.context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager

  private var listener: ClipboardManager.OnPrimaryClipChangedListener? = null
  private var focusObserver: ViewTreeObserver? = null
  private var focusListener: ViewTreeObserver.OnWindowFocusChangeListener? = null

  /** The timestamp of the clip last seen, or null while it could not be read (no focus yet). */
  private var seenClip: Long? = null

  /** The primary clip's timestamp, which changes with every copy; null when it cannot be read. */
  private fun clipStamp(): Long? =
    runCatching { manager.primaryClipDescription?.timestamp }.getOrNull()

  private fun release() {
    listener?.let { manager.removePrimaryClipChangedListener(it) }
    listener = null
    focusListener?.let { listener -> focusObserver?.takeIf { it.isAlive }?.removeOnWindowFocusChangeListener(listener) }
    focusListener = null
    focusObserver = null
  }

  override fun dispose() {
    release()
  }

  override var onChange: Callback<() -> Unit>? = null
    set(value) {
      field = value
      release()
      if (value != null) {
        seenClip = clipStamp()
        val next = ClipboardManager.OnPrimaryClipChangedListener {
          seenClip = clipStamp()
          onChange?.callOnUI()
        }
        manager.addPrimaryClipChangedListener(next)
        listener = next
        // The clipboard reads as empty until the window has focus, which comes after the activity
        // resumes, and nothing reports a copy made in another app, so gaining focus is the cue to
        // check again.
        runCatching {
          val observer = AndroidHost.activity.window.decorView.viewTreeObserver
          // Only a clip with a new timestamp counts: regaining focus alone (a dialog, the shade) is not a change.
          val focus =
            ViewTreeObserver.OnWindowFocusChangeListener { hasFocus ->
              if (!hasFocus) return@OnWindowFocusChangeListener
              val stamp = clipStamp()
              val previous = seenClip
              if (stamp != null) seenClip = stamp
              if (stamp != null && previous != null && stamp != previous) onChange?.callOnUI()
            }
          observer.addOnWindowFocusChangeListener(focus)
          focusObserver = observer
          focusListener = focus
        }
      }
    }

  override fun set(text: String) {
    manager.setPrimaryClip(ClipData.newPlainText(null, text))
  }

  override fun get(): Promise<String?> =
    Promise.async {
      withContext(Dispatchers.Main) {
        runCatching {
          val clip = manager.primaryClip
          if (clip == null || clip.itemCount == 0) null else clip.getItemAt(0).coerceToText(AndroidHost.context)?.toString()
        }.getOrNull()
      }
    }

  override fun hasText(): Boolean =
    manager.hasPrimaryClip() && manager.primaryClipDescription?.hasMimeType("text/*") == true

  companion object : HybridClipboardSpec.Companion {
    override fun constructor() = HybridClipboard()
  }
}

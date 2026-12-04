package com.margelo.nitro.splash

import android.net.Uri
import android.widget.FrameLayout
import android.widget.VideoView
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callOnUI
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState

/** Plays a video from `res/raw` once, muted and without controls, and reports its end. */
class HybridSplashVideo private constructor(
  private val video: VideoView,
  override val nativeState: ViewState,
) : HybridSplashVideoSpec(), NativeView, ViewOperations by nativeState {
  private var ended = false

  override var onEnd: Callback<() -> Unit>? = null

  // VideoView keeps the video's aspect ratio inside its frame, so both modes letterbox.
  override var resizeMode: SplashVideoResizeMode = SplashVideoResizeMode.COVER

  override var source: String = ""
    set(value) {
      if (field == value) return
      field = value
      play()
    }

  init {
    nativeState.bind(this)
    video.setOnPreparedListener { player ->
      player.setVolume(0f, 0f)
      video.start()
    }
    video.setOnCompletionListener { finish() }
    video.setOnErrorListener { _, _, _ ->
      finish()
      true
    }
  }

  private fun play() {
    val context = AndroidHost.context
    val name = source.substringBeforeLast('.').lowercase()
    val id = context.resources.getIdentifier(name, "raw", context.packageName)
    if (id == 0) {
      finish()
      return
    }
    video.setVideoURI(Uri.parse("android.resource://${context.packageName}/$id"))
  }

  private fun finish() {
    if (ended) return
    ended = true
    onEnd?.callOnUI()
  }

  companion object : HybridSplashVideoSpec.Companion {
    override fun constructor(): HybridSplashVideo {
      val container = FrameLayout(AndroidHost.context)
      val video = VideoView(AndroidHost.context)
      container.addView(video, FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT))
      return HybridSplashVideo(video, ViewState(container))
    }
  }
}

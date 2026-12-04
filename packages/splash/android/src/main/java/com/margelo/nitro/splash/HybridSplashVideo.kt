package com.margelo.nitro.splash

import android.graphics.Matrix
import android.graphics.SurfaceTexture
import android.media.MediaPlayer
import android.net.Uri
import android.view.Surface
import android.view.TextureView
import android.widget.FrameLayout
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callOnUI
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState

/**
 * Plays a video from `res/raw` once, muted and without controls, and reports its end.
 *
 * It draws into a TextureView rather than a VideoView: a VideoView's SurfaceView sits outside the
 * view hierarchy, so the splash overlay showed it as a black hole and could not fade it.
 */
class HybridSplashVideo private constructor(
  private val texture: TextureView,
  override val nativeState: ViewState,
) : HybridSplashVideoSpec(), NativeView, ViewOperations by nativeState, TextureView.SurfaceTextureListener {
  private var ended = false
  private var player: MediaPlayer? = null
  private var surface: Surface? = null

  override var onEnd: Callback<() -> Unit>? = null

  override var resizeMode: SplashVideoResizeMode = SplashVideoResizeMode.COVER
    set(value) {
      field = value
      applyResizeMode()
    }

  override var source: String = ""
    set(value) {
      if (field == value) return
      field = value
      play()
    }

  init {
    nativeState.bind(this)
    texture.surfaceTextureListener = this
    texture.addOnLayoutChangeListener { _, _, _, _, _, _, _, _, _ -> applyResizeMode() }
  }

  private fun play() {
    val target = surface ?: return
    if (source.isEmpty() || ended || player != null) return
    val context = AndroidHost.context
    val name = source.substringBeforeLast('.').lowercase()
    val id = context.resources.getIdentifier(name, "raw", context.packageName)
    if (id == 0) {
      finish()
      return
    }
    val media = MediaPlayer()
    player = media
    try {
      media.setDataSource(context, Uri.parse("android.resource://${context.packageName}/$id"))
      media.setSurface(target)
      media.setVolume(0f, 0f)
      media.setOnVideoSizeChangedListener { _, _, _ -> applyResizeMode() }
      media.setOnPreparedListener { it.start() }
      media.setOnCompletionListener { finish() }
      media.setOnErrorListener { _, _, _ ->
        finish()
        true
      }
      media.prepareAsync()
    } catch (error: Exception) {
      finish()
    }
  }

  // Scales the texture so the video keeps its aspect ratio: `cover` fills and crops, `contain` letterboxes.
  private fun applyResizeMode() {
    val media = player ?: return
    val viewWidth = texture.width.toFloat()
    val viewHeight = texture.height.toFloat()
    val videoWidth = media.videoWidth.toFloat()
    val videoHeight = media.videoHeight.toFloat()
    if (viewWidth == 0f || viewHeight == 0f || videoWidth == 0f || videoHeight == 0f) return
    val fit = videoWidth / videoHeight / (viewWidth / viewHeight)
    val (scaleX, scaleY) =
      when {
        (resizeMode == SplashVideoResizeMode.COVER) == (fit > 1f) -> Pair(fit, 1f)
        else -> Pair(1f, 1f / fit)
      }
    texture.setTransform(Matrix().apply { setScale(scaleX, scaleY, viewWidth / 2, viewHeight / 2) })
  }

  private fun finish() {
    if (ended) return
    ended = true
    release()
    onEnd?.callOnUI()
  }

  private fun release() {
    player?.release()
    player = null
  }

  override fun onSurfaceTextureAvailable(texture: SurfaceTexture, width: Int, height: Int) {
    surface = Surface(texture)
    play()
  }

  override fun onSurfaceTextureSizeChanged(texture: SurfaceTexture, width: Int, height: Int) = applyResizeMode()

  override fun onSurfaceTextureDestroyed(texture: SurfaceTexture): Boolean {
    release()
    surface?.release()
    surface = null
    return true
  }

  override fun onSurfaceTextureUpdated(texture: SurfaceTexture) = Unit

  companion object : HybridSplashVideoSpec.Companion {
    override fun constructor(): HybridSplashVideo {
      // ViewState sets a background, which a TextureView refuses, so a plain container carries it.
      val container = FrameLayout(AndroidHost.context)
      val texture = TextureView(AndroidHost.context)
      container.addView(texture, FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT))
      return HybridSplashVideo(texture, ViewState(container))
    }
  }
}

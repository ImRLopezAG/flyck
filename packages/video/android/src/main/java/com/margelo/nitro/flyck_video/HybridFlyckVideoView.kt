package com.margelo.nitro.flyck_video

import android.app.PictureInPictureParams
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.Rect
import android.os.Build
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.util.Rational
import androidx.annotation.OptIn
import androidx.core.app.PictureInPictureModeChangedInfo
import androidx.core.util.Consumer
import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DefaultDataSource
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.Promise
import com.margelo.nitro.core.RuntimeResources
import com.margelo.nitro.core.callSync
import com.margelo.nitro.core.resolve
import com.margelo.nitro.renderer.ActivityAttachment
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.NitroViewGroup
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState
import java.io.IOException

/** Runs a JavaScript callback, reporting what it throws instead of crashing the player. */
private inline fun report(call: () -> Unit) {
  try {
    call()
  } catch (error: Throwable) {
    android.util.Log.e("FlyckVideo", "A video callback threw.", error)
  }
}

/**
 * A seek waiting for the video to be ready: one from JavaScript, or the position to restore after
 * the view comes back to the window.
 */
private class PendingSeek(val seconds: Double, val promise: Promise<Unit>?)

private val MEDIA_AUDIO: AudioAttributes =
  AudioAttributes.Builder().setUsage(C.USAGE_MEDIA).setContentType(C.AUDIO_CONTENT_TYPE_MOVIE).build()

/**
 * A video player: Media3 ExoPlayer drawn by a `PlayerView`, with its controller when `controls`
 * is on. The player exists only while the view is in a window: it is released when the view
 * leaves, and created again, at the same position, when it returns. It pauses while the app is
 * in the background.
 */
@OptIn(UnstableApi::class)
class HybridFlyckVideoView private constructor(
  private val shell: Shell,
  override val nativeState: ViewState,
) : HybridFlyckVideoViewSpec(), NativeView, ViewOperations by nativeState, ActivityAttachment, AutoCloseable {
  private val playerView = PlayerView(shell.context)
  private val main = Handler(Looper.getMainLooper())
  private var player: ExoPlayer? = null
  private var status = VideoStatus.IDLE
  private var pendingSeek: PendingSeek? = null
  /** Plays once the video is ready: after a retry from play(), or to resume after the window. */
  private var playWhenReady = false
  /** Paused because the app went to the background, so it resumes when the app returns. */
  private var resumeOnStart = false
  private var needsLoad = false
  private var closed = false

  override var source: String = ""
    set(value) {
      if (field != value) needsLoad = true
      field = value
    }
  override var headers: Map<String, String> = emptyMap()
    set(value) {
      if (field != value) needsLoad = true
      field = value
    }
  private var activity: FragmentActivity? = null
  override var pictureInPicture = false
  override val pictureInPictureSupported: Boolean
    get() = pictureInPicture && Build.VERSION.SDK_INT >= 26 &&
      activity?.packageManager?.hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE) == true

  /** This player asked for Picture in Picture, so the activity's next change is about it. */
  private var pipRequested = false
  private var pipActive = false
  override val pictureInPictureActive: Boolean
    get() = pipActive
  override var onPictureInPicture: Callback<(active: Boolean) -> Unit>? = null

  /** The whole activity shrinks into Picture in Picture; this follows it for the player that asked. */
  private val pipListener =
    Consumer<PictureInPictureModeChangedInfo> { info -> pictureInPictureChanged(info.isInPictureInPictureMode) }

  override fun enterPictureInPicture(): Boolean {
    val host = activity ?: return false
    if (Build.VERSION.SDK_INT < 26 || !pictureInPictureSupported || !shell.isShown ||
      player?.playbackState != Player.STATE_READY || host.isFinishing || host.isDestroyed) return false
    if (host.isInPictureInPictureMode) return pipActive
    return try {
      pipRequested = true
      host.enterPictureInPictureMode(pictureInPictureParams()).also { if (!it) pipRequested = false }
    } catch (_: RuntimeException) {
      // Missing activity opt-in, restricted system settings or a host no longer in the foreground.
      pipRequested = false
      false
    }
  }

  /** The window's shape from the video's, within the range Android accepts, growing from the player. */
  private fun pictureInPictureParams(): PictureInPictureParams {
    val builder = PictureInPictureParams.Builder()
    val size = player?.videoSize
    if (size != null && size.width > 0 && size.height > 0) {
      val ratio = (size.width * size.pixelWidthHeightRatio / size.height).coerceIn(0.42f, 2.39f)
      builder.setAspectRatio(Rational((ratio * 10_000).toInt(), 10_000))
    }
    val bounds = Rect()
    if (shell.getGlobalVisibleRect(bounds)) builder.setSourceRectHint(bounds)
    return builder.build()
  }

  private fun pictureInPictureChanged(active: Boolean) {
    if (closed) return
    if (!active) pipRequested = false
    if (active == pipActive || (active && !pipRequested)) return
    pipActive = active
    // The controller doesn't fit the small window; it comes back with the full screen.
    playerView.useController = controls && !active
    if (active) playerView.hideController()
    report { onPictureInPicture?.callSync(active) }
    // Closed while the view was off screen: release the player now, as leaving the window would have.
    if (!active && !shell.isAttachedToWindow) leaveWindow()
  }

  override var controls: Boolean = false
    set(value) {
      field = value
      playerView.useController = value && !pipActive
      if (!value) playerView.hideController()
    }
  override var autoplay: Boolean = false
  override var loop: Boolean = false
    set(value) {
      field = value
      player?.repeatMode = if (value) Player.REPEAT_MODE_ONE else Player.REPEAT_MODE_OFF
    }
  override var muted: Boolean = false
    set(value) {
      field = value
      player?.let {
        it.volume = if (value) 0f else 1f
        // Muted video doesn't take audio focus, so it doesn't stop music playing in another app.
        it.setAudioAttributes(MEDIA_AUDIO, !value)
      }
    }
  override var contentFit: VideoContentFit = VideoContentFit.CONTAIN
    set(value) {
      field = value
      playerView.resizeMode =
        when (value) {
          VideoContentFit.CONTAIN -> AspectRatioFrameLayout.RESIZE_MODE_FIT
          VideoContentFit.COVER -> AspectRatioFrameLayout.RESIZE_MODE_ZOOM
          VideoContentFit.FILL -> AspectRatioFrameLayout.RESIZE_MODE_FILL
        }
    }
  override var onStatus: Callback<(status: VideoStatus, duration: Double, error: String) -> Unit>? = null
  override var onProgress: Callback<(currentTime: Double, duration: Double) -> Unit>? = null
  override var onEnd: Callback<() -> Unit>? = null

  private val progress =
    object : Runnable {
      override fun run() {
        if (player?.isPlaying == true) {
          reportProgress()
          main.postDelayed(this, 250)
        }
      }
    }

  private val listener =
    object : Player.Listener {
      override fun onPlaybackStateChanged(state: Int) {
        when (state) {
          Player.STATE_READY -> {
            if (status == VideoStatus.LOADING || status == VideoStatus.IDLE) {
              setStatus(VideoStatus.READY)
              pendingSeek?.let {
                pendingSeek = null
                performSeek(it.seconds, it.promise)
              }
              if (autoplay || playWhenReady) {
                playWhenReady = false
                player?.play()
              }
            } else if (status == VideoStatus.BUFFERING) {
              setStatus(if (player?.isPlaying == true) VideoStatus.PLAYING else VideoStatus.PAUSED)
            }
          }
          Player.STATE_BUFFERING -> if (status == VideoStatus.PLAYING) setStatus(VideoStatus.BUFFERING)
          Player.STATE_ENDED -> {
            reportProgress()
            setStatus(VideoStatus.ENDED)
            report { onEnd?.callSync() }
          }
          else -> Unit
        }
      }

      override fun onIsPlayingChanged(isPlaying: Boolean) {
        if (status == VideoStatus.LOADING || status == VideoStatus.IDLE || status == VideoStatus.ERROR) return
        if (isPlaying) {
          setStatus(VideoStatus.PLAYING)
          main.removeCallbacks(progress)
          main.post(progress)
        } else if (player?.playbackState == Player.STATE_READY) {
          setStatus(VideoStatus.PAUSED)
        }
      }

      override fun onMediaItemTransition(mediaItem: MediaItem?, reason: Int) {
        // A loop restarts the item: report the end before playback starts again.
        if (reason == Player.MEDIA_ITEM_TRANSITION_REASON_REPEAT) report { onEnd?.callSync() }
      }

      override fun onPlayerError(error: PlaybackException) {
        playWhenReady = false
        setStatus(VideoStatus.ERROR, error.message ?: "The video could not be played.")
        pendingSeek?.promise?.reject(error)
        pendingSeek = null
      }
    }

  private val lifecycle =
    object : DefaultLifecycleObserver {
      override fun onStop(owner: LifecycleOwner) {
        val player = player ?: return
        resumeOnStart = player.isPlaying
        player.pause()
      }

      override fun onStart(owner: LifecycleOwner) {
        if (resumeOnStart) player?.play()
        resumeOnStart = false
      }
    }

  init {
    nativeState.bind(this)
    RuntimeResources.register(this)
    playerView.useController = false
    playerView.setShowBuffering(PlayerView.SHOW_BUFFERING_WHEN_PLAYING)
    shell.addView(playerView)
    shell.onAttached = { attached ->
      if (attached) {
        if (needsLoad || (player == null && source.isNotEmpty())) load()
      } else {
        leaveWindow()
      }
    }
    AndroidHost.register(this)
    onActivityAttached(AndroidHost.activity)
  }

  override fun onActivityAttached(activity: FragmentActivity) {
    if (closed || this.activity === activity) return
    onActivityDetached()
    this.activity = activity
    activity.lifecycle.addObserver(lifecycle)
    activity.addOnPictureInPictureModeChangedListener(pipListener)
  }

  override fun onActivityDetached() {
    activity?.lifecycle?.removeObserver(lifecycle)
    activity?.removeOnPictureInPictureModeChangedListener(pipListener)
    activity = null
  }

  override fun afterUpdate() {
    nativeState.afterUpdate()
    // A video off screen loads when it gets there, so views that never show hold no player.
    if (!needsLoad || !shell.isAttachedToWindow) return
    load()
  }

  override val currentTime: Double
    get() = (player?.currentPosition ?: 0L) / 1000.0

  override val duration: Double
    get() = player?.duration?.takeIf { it > 0 }?.let { it / 1000.0 } ?: 0.0

  override fun play() {
    if (status == VideoStatus.ERROR) {
      // Try the source again, such as after the network came back.
      playWhenReady = true
      return load()
    }
    val player = player
    if (player == null) {
      // Not loaded yet, such as off screen: plays once it is.
      playWhenReady = source.isNotEmpty()
      return
    }
    if (player.playbackState == Player.STATE_ENDED) player.seekTo(0)
    player.play()
  }

  override fun pause() {
    playWhenReady = false
    player?.pause()
  }

  override fun seek(seconds: Double): Promise<Unit> {
    val promise = Promise<Unit>()
    main.post {
      val player = player
      when {
        source.isEmpty() || status == VideoStatus.ERROR -> promise.reject(IOException("There is no video to seek in."))
        player == null || player.playbackState == Player.STATE_IDLE || status == VideoStatus.LOADING -> {
          // Applied once the video is ready; a newer seek replaces this one, which settles now.
          pendingSeek?.promise?.resolve()
          pendingSeek = PendingSeek(seconds, promise)
        }
        else -> performSeek(seconds, promise)
      }
    }
    return promise
  }

  private fun performSeek(seconds: Double, promise: Promise<Unit>?) {
    val player = player ?: return run { promise?.resolve() }
    val total = duration
    val clamped = (if (total > 0) minOf(seconds, total) else seconds).coerceAtLeast(0.0)
    player.seekTo((clamped * 1000).toLong())
    if (status == VideoStatus.ENDED) setStatus(VideoStatus.PAUSED)
    // ExoPlayer applies a seek asynchronously; the position reads back at once.
    main.post {
      reportProgress()
      promise?.resolve()
    }
  }

  private fun setStatus(next: VideoStatus, error: String = "") {
    if (next == status && next != VideoStatus.ERROR) return
    status = next
    val total = duration
    report { onStatus?.callSync(next, total, error) }
  }

  private fun reportProgress() {
    val current = currentTime
    val total = duration
    report { onProgress?.callSync(current, total) }
  }

  /**
   * Off screen: the player and its decoder go, keeping where it was to pick up from on return. Not
   * while in Picture in Picture, which plays on from this player.
   */
  private fun leaveWindow() {
    if (pipActive) return
    val player = player ?: return
    val position = currentTime
    val wasPlaying = player.isPlaying || playWhenReady
    val waiting = pendingSeek
    release()
    pendingSeek = waiting ?: if (position > 0) PendingSeek(position, null) else null
    playWhenReady = wasPlaying
    needsLoad = true
  }

  private fun load() {
    needsLoad = false
    release()
    if (source.isEmpty()) {
      pendingSeek?.promise?.reject(IOException("The video was unloaded."))
      pendingSeek = null
      playWhenReady = false
      return setStatus(VideoStatus.IDLE)
    }
    val context = shell.context
    val http = DefaultHttpDataSource.Factory().setAllowCrossProtocolRedirects(true).setDefaultRequestProperties(headers)
    val factory = DefaultMediaSourceFactory(DefaultDataSource.Factory(context, http))
    val player =
      ExoPlayer.Builder(context)
        .setMediaSourceFactory(factory)
        .setAudioAttributes(MEDIA_AUDIO, !muted)
        .setHandleAudioBecomingNoisy(true)
        .build()
    player.repeatMode = if (loop) Player.REPEAT_MODE_ONE else Player.REPEAT_MODE_OFF
    player.volume = if (muted) 0f else 1f
    player.addListener(listener)
    player.setMediaItem(MediaItem.fromUri(Uri.parse(source)))
    this.player = player
    playerView.player = player
    status = VideoStatus.IDLE
    setStatus(VideoStatus.LOADING)
    player.prepare()
  }

  private fun release() {
    main.removeCallbacks(progress)
    player?.let {
      it.removeListener(listener)
      it.release()
    }
    player = null
    playerView.player = null
  }

  override fun close() {
    if (Looper.myLooper() != Looper.getMainLooper()) {
      main.post { close() }
      return
    }
    if (closed) return
    closed = true
    release()
    pendingSeek?.promise?.resolve()
    pendingSeek = null
    onActivityDetached()
  }

  override fun dispose() {
    close()
    super.dispose()
  }

  /** The view Nitro lays out; the player view fills it. */
  private class Shell(context: Context) : NitroViewGroup(context) {
    var onAttached: ((Boolean) -> Unit)? = null

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
      val width = MeasureSpec.getSize(widthMeasureSpec)
      val height = MeasureSpec.getSize(heightMeasureSpec)
      for (index in 0 until childCount)
        getChildAt(index).measure(
          MeasureSpec.makeMeasureSpec(width, MeasureSpec.EXACTLY),
          MeasureSpec.makeMeasureSpec(height, MeasureSpec.EXACTLY),
        )
      setMeasuredDimension(width, height)
    }

    override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
      for (index in 0 until childCount) getChildAt(index).layout(0, 0, r - l, b - t)
    }

    override fun onAttachedToWindow() {
      super.onAttachedToWindow()
      onAttached?.invoke(true)
    }

    override fun onDetachedFromWindow() {
      super.onDetachedFromWindow()
      onAttached?.invoke(false)
    }
  }

  companion object : HybridFlyckVideoViewSpec.Companion {
    override fun constructor(): HybridFlyckVideoView {
      val shell = Shell(AndroidHost.context)
      return HybridFlyckVideoView(shell, ViewState(shell))
    }
  }
}

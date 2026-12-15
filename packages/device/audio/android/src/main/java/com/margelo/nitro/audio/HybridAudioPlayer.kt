package com.margelo.nitro.audio

import android.Manifest
import android.content.pm.PackageManager
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.MediaPlayer
import android.net.Uri
import android.os.PowerManager
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.Promise
import com.margelo.nitro.core.RuntimeResources
import com.margelo.nitro.core.callAndForget
import com.margelo.nitro.renderer.AndroidHost

/**
 * `MediaPlayer` for a local file, with seeking and audio focus. With `enableBackground` it takes
 * lasting focus, keeps the CPU awake while playing (when the app holds `WAKE_LOCK`) and drives the
 * media session and foreground service in `MediaControls`, so it plays on in the background.
 */
class HybridAudioPlayer : HybridAudioPlayerSpec(), AutoCloseable {
  private var player: MediaPlayer? = null
  @Volatile private var current = NativePlayerState.IDLE
  /** What the system controls show; null while background playback is off. */
  private var nowPlaying: NativeNowPlaying? = null
  private var skipMs = 15_000.0

  override var onRemoteCommand: Callback<(command: NativeRemoteCommand, positionMs: Double) -> Unit>? = null

  private val onLoss: () -> Unit = {
    synchronized(this) {
      if (current == NativePlayerState.PLAYING) {
        runCatching { player?.pause() }
        current = NativePlayerState.INTERRUPTED
        publish()
      }
    }
  }
  private val focus = AudioFocus(AudioAttributes.USAGE_MEDIA, AudioManager.AUDIOFOCUS_GAIN_TRANSIENT, onLoss)
  /** Background playback is the app's main audio, like music: lasting focus. */
  private val lastingFocus = AudioFocus(AudioAttributes.USAGE_MEDIA, AudioManager.AUDIOFOCUS_GAIN, onLoss)

  init {
    // A JavaScript reload drops the player without unload(): stop it and its service then too.
    runCatching { RuntimeResources.register(this) }
  }

  override fun close() = unload()

  override fun load(uri: String): Promise<Double> =
    Promise.async {
      synchronized(this) {
        release()
        val next = MediaPlayer()
        try {
          next.setAudioAttributes(
            AudioAttributes.Builder()
              .setUsage(AudioAttributes.USAGE_MEDIA)
              .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
              .build()
          )
          next.setDataSource(AndroidHost.context, Uri.parse(uri))
          next.prepare()
        } catch (error: Exception) {
          next.release()
          throw IllegalStateException("Could not open $uri: ${error.message}", error)
        }
        next.setOnCompletionListener {
          synchronized(this) {
            current = NativePlayerState.ENDED
            releaseFocus()
            publish()
          }
        }
        player = next
        if (nowPlaying != null) keepAwake(next)
        current = NativePlayerState.PAUSED
        publish()
        next.duration.toDouble()
      }
    }

  override fun play() {
    synchronized(this) { playNow() }
  }

  private fun playNow() {
    val active = player ?: return
    if (current == NativePlayerState.ENDED) active.seekTo(0)
    (if (nowPlaying != null) lastingFocus else focus).acquire()
    active.start()
    current = NativePlayerState.PLAYING
    val info = nowPlaying
    if (info != null) MediaControls.claim(this, info, true, active.currentPosition.toLong(), active.duration.toLong())
  }

  override fun pause() {
    synchronized(this) { pauseNow() }
  }

  private fun pauseNow() {
    if (current != NativePlayerState.PLAYING) return
    player?.pause()
    current = NativePlayerState.PAUSED
    releaseFocus()
    publish()
  }

  override fun seek(positionMs: Double) {
    synchronized(this) { seekNow(positionMs) }
  }

  private fun seekNow(positionMs: Double) {
    val active = player ?: return
    active.seekTo(positionMs.toInt().coerceIn(0, active.duration))
    if (current == NativePlayerState.ENDED) current = NativePlayerState.PAUSED
    publish(positionMs.toLong().coerceIn(0, active.duration.toLong()))
  }

  override fun unload() {
    synchronized(this) {
      release()
      endBackground()
    }
  }

  private fun release() {
    player?.let {
      runCatching { it.stop() }
      it.release()
    }
    player = null
    current = NativePlayerState.IDLE
    releaseFocus()
  }

  private fun releaseFocus() {
    focus.release()
    lastingFocus.release()
  }

  override fun state(): NativePlayerState = current

  override fun positionMs(): Double = synchronized(this) { positionNow() }

  private fun positionNow(): Double {
    val active = player ?: return 0.0
    return if (current == NativePlayerState.ENDED) active.duration.toDouble() else active.currentPosition.toDouble()
  }

  override fun durationMs(): Double = synchronized(this) { player?.duration?.toDouble() ?: 0.0 }

  override fun backgroundSupport(): NativeBackgroundSupport = MediaControls.support()

  override fun enableBackground(nowPlaying: NativeNowPlaying, skipIntervalMs: Double): NativeBackgroundSupport {
    val support = MediaControls.support()
    if (support != NativeBackgroundSupport.AVAILABLE) return support
    synchronized(this) {
      val wasOff = this.nowPlaying == null
      this.nowPlaying = nowPlaying
      skipMs = skipIntervalMs.coerceAtLeast(1000.0)
      val active = player
      if (active != null) {
        if (wasOff) keepAwake(active)
        if (current == NativePlayerState.PLAYING) {
          if (wasOff) {
            focus.release()
            lastingFocus.acquire()
          }
          MediaControls.claim(this, nowPlaying, true, active.currentPosition.toLong(), active.duration.toLong())
        } else {
          publish()
        }
      }
    }
    return support
  }

  override fun disableBackground() {
    synchronized(this) {
      if (nowPlaying == null) return
      endBackground()
      if (current == NativePlayerState.PLAYING) {
        lastingFocus.release()
        focus.acquire()
      }
    }
  }

  private fun endBackground() {
    if (nowPlaying == null) return
    nowPlaying = null
    MediaControls.resign(this)
  }

  /** Holds a partial wake lock while playing, so playback with the screen off doesn't stall. */
  private fun keepAwake(active: MediaPlayer) {
    val context = AndroidHost.context
    if (context.checkSelfPermission(Manifest.permission.WAKE_LOCK) == PackageManager.PERMISSION_GRANTED)
      active.setWakeMode(context, PowerManager.PARTIAL_WAKE_LOCK)
  }

  /** Applies a system control and tells JavaScript. */
  internal fun remote(command: NativeRemoteCommand, positionMs: Double) {
    val position =
      synchronized(this) {
        val active = player ?: return
        if (nowPlaying == null) return
        when (command) {
          NativeRemoteCommand.PLAY -> playNow()
          NativeRemoteCommand.PAUSE -> pauseNow()
          NativeRemoteCommand.SEEK -> seekNow(positionMs)
          NativeRemoteCommand.SKIPFORWARD -> seekNow(active.currentPosition + skipMs)
          NativeRemoteCommand.SKIPBACKWARD -> seekNow(active.currentPosition - skipMs)
        }
        positionNow()
      }
    onRemoteCommand?.callAndForget(command, position)
  }

  /** Shows the current state in the system controls, if this player owns them. Call holding the lock. */
  private fun publish(positionMs: Long? = null) {
    val info = nowPlaying ?: return
    val active = player ?: return
    MediaControls.show(
      this,
      info,
      current == NativePlayerState.PLAYING,
      positionMs ?: positionNow().toLong(),
      active.duration.toLong(),
    )
  }

  companion object : HybridAudioPlayerSpec.Companion {
    override fun constructor() = HybridAudioPlayer()
  }
}

package com.margelo.nitro.audio

import android.media.AudioAttributes
import android.media.AudioManager
import android.media.MediaPlayer
import android.net.Uri
import com.margelo.nitro.core.Promise
import com.margelo.nitro.renderer.AndroidHost

/** `MediaPlayer` for a local file, with seeking and audio focus. */
class HybridAudioPlayer : HybridAudioPlayerSpec() {
  private var player: MediaPlayer? = null
  @Volatile private var current = NativePlayerState.IDLE

  private val focus =
    AudioFocus(AudioAttributes.USAGE_MEDIA, AudioManager.AUDIOFOCUS_GAIN_TRANSIENT) {
      synchronized(this) {
        if (current == NativePlayerState.PLAYING) {
          runCatching { player?.pause() }
          current = NativePlayerState.INTERRUPTED
        }
      }
    }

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
          current = NativePlayerState.ENDED
          focus.release()
        }
        player = next
        current = NativePlayerState.PAUSED
        next.duration.toDouble()
      }
    }

  override fun play() {
    synchronized(this) {
      val active = player ?: return
      if (current == NativePlayerState.ENDED) active.seekTo(0)
      focus.acquire()
      active.start()
      current = NativePlayerState.PLAYING
    }
  }

  override fun pause() {
    synchronized(this) {
      if (current != NativePlayerState.PLAYING) return
      player?.pause()
      current = NativePlayerState.PAUSED
      focus.release()
    }
  }

  override fun seek(positionMs: Double) {
    synchronized(this) {
      val active = player ?: return
      active.seekTo(positionMs.toInt().coerceIn(0, active.duration))
      if (current == NativePlayerState.ENDED) current = NativePlayerState.PAUSED
    }
  }

  override fun unload() {
    synchronized(this) { release() }
  }

  private fun release() {
    player?.let {
      runCatching { it.stop() }
      it.release()
    }
    player = null
    current = NativePlayerState.IDLE
    focus.release()
  }

  override fun state(): NativePlayerState = current

  override fun positionMs(): Double =
    synchronized(this) {
      val active = player ?: return 0.0
      if (current == NativePlayerState.ENDED) active.duration.toDouble() else active.currentPosition.toDouble()
    }

  override fun durationMs(): Double = synchronized(this) { player?.duration?.toDouble() ?: 0.0 }

  companion object : HybridAudioPlayerSpec.Companion {
    override fun constructor() = HybridAudioPlayer()
  }
}

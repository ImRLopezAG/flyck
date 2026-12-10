package com.margelo.nitro.audio

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaRecorder
import android.os.Build
import android.os.SystemClock
import com.margelo.nitro.core.Promise
import com.margelo.nitro.renderer.AndroidHost
import java.io.File
import java.util.UUID

/**
 * Audio focus for voice notes, shared by the recorder and the player. Another app taking focus,
 * such as a phone call, calls `onLoss`.
 */
internal class AudioFocus(private val usage: Int, private val gain: Int, private val onLoss: () -> Unit) {
  private val manager: AudioManager
    get() = AndroidHost.context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
  private var request: AudioFocusRequest? = null
  private val listener =
    AudioManager.OnAudioFocusChangeListener { change ->
      if (change == AudioManager.AUDIOFOCUS_LOSS || change == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) onLoss()
    }

  fun acquire() {
    if (Build.VERSION.SDK_INT >= 26) {
      val attributes =
        AudioAttributes.Builder().setUsage(usage).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build()
      val next = AudioFocusRequest.Builder(gain).setAudioAttributes(attributes).setOnAudioFocusChangeListener(listener).build()
      request = next
      manager.requestAudioFocus(next)
    } else {
      @Suppress("DEPRECATION")
      manager.requestAudioFocus(listener, AudioManager.STREAM_MUSIC, gain)
    }
  }

  fun release() {
    if (Build.VERSION.SDK_INT >= 26) {
      request?.let { manager.abandonAudioFocusRequest(it) }
      request = null
    } else {
      @Suppress("DEPRECATION")
      manager.abandonAudioFocus(listener)
    }
  }
}

/** `MediaRecorder` writing AAC in an MPEG-4 container (`.m4a`) to the app files folder. */
class HybridAudioRecorder : HybridAudioRecorderSpec() {
  private var recorder: MediaRecorder? = null
  private var file: File? = null
  @Volatile private var current = NativeRecorderState.IDLE
  @Volatile private var interruptionCount = 0
  /** Recorded time before the current stretch, and when that stretch started (uptime). */
  private var recordedMs = 0L
  private var stretchStart = 0L

  private val focus =
    AudioFocus(AudioAttributes.USAGE_VOICE_COMMUNICATION, AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_EXCLUSIVE) {
      synchronized(this) {
        if (current == NativeRecorderState.RECORDING) {
          runCatching { recorder?.pause() }
          closeStretch()
          current = NativeRecorderState.INTERRUPTED
          interruptionCount += 1
        }
      }
    }

  private fun closeStretch() {
    recordedMs += SystemClock.uptimeMillis() - stretchStart
  }

  override fun start(options: NativeRecordOptions): Promise<String> =
    Promise.async {
      val context = AndroidHost.context
      check(context.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
        "The microphone permission is not granted. Ask for it with @flyck/permissions first."
      }
      synchronized(this) {
        check(recorder == null) { "A recording is already in progress." }
        val folder = File(context.filesDir, "flyck-audio").apply { mkdirs() }
        val target = File(folder, "voice-${UUID.randomUUID()}.m4a")
        @Suppress("DEPRECATION")
        val next = if (Build.VERSION.SDK_INT >= 31) MediaRecorder(context) else MediaRecorder()
        try {
          next.setAudioSource(MediaRecorder.AudioSource.MIC)
          next.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
          next.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
          next.setAudioSamplingRate(options.sampleRate.toInt())
          next.setAudioEncodingBitRate(options.bitRate.toInt())
          next.setAudioChannels(options.channels.toInt())
          next.setOutputFile(target.absolutePath)
          next.prepare()
          next.start()
        } catch (error: Exception) {
          next.release()
          target.delete()
          throw IllegalStateException("The recorder could not start: ${error.message}", error)
        }
        recorder = next
        file = target
        recordedMs = 0
        stretchStart = SystemClock.uptimeMillis()
        interruptionCount = 0
        current = NativeRecorderState.RECORDING
        focus.acquire()
        "file://${target.absolutePath}"
      }
    }

  override fun pause() {
    synchronized(this) {
      if (current != NativeRecorderState.RECORDING) return
      recorder?.pause()
      closeStretch()
      current = NativeRecorderState.PAUSED
    }
  }

  override fun resume() {
    synchronized(this) {
      if (current != NativeRecorderState.PAUSED && current != NativeRecorderState.INTERRUPTED) return
      focus.acquire()
      recorder?.resume()
      stretchStart = SystemClock.uptimeMillis()
      current = NativeRecorderState.RECORDING
    }
  }

  override fun stop(): Promise<NativeRecording> =
    Promise.async {
      synchronized(this) {
        val active = checkNotNull(recorder) { "There is no recording to stop." }
        val target = file!!
        val duration = elapsed()
        try {
          active.stop()
        } catch (error: RuntimeException) {
          // Stopping right after starting leaves no valid file.
          active.release()
          reset()
          target.delete()
          throw IllegalStateException("The recording was too short to keep.", error)
        }
        active.release()
        reset()
        NativeRecording("file://${target.absolutePath}", duration.toDouble(), target.length().toDouble(), "audio/mp4")
      }
    }

  override fun cancel() {
    synchronized(this) {
      val active = recorder ?: return
      runCatching { active.stop() }
      active.release()
      file?.delete()
      reset()
    }
  }

  private fun reset() {
    recorder = null
    file = null
    current = NativeRecorderState.IDLE
    focus.release()
  }

  private fun elapsed(): Long =
    if (current == NativeRecorderState.RECORDING) recordedMs + SystemClock.uptimeMillis() - stretchStart else recordedMs

  override fun state(): NativeRecorderState = current

  override fun durationMs(): Double = synchronized(this) { if (recorder == null) 0.0 else elapsed().toDouble() }

  override fun level(): Double {
    val active = recorder ?: return 0.0
    if (current != NativeRecorderState.RECORDING) return 0.0
    // The peak amplitude since the last call, 0 to 32767, on a log scale like iOS's meters.
    val amplitude = runCatching { active.maxAmplitude }.getOrDefault(0)
    if (amplitude <= 0) return 0.0
    val db = 20 * Math.log10(amplitude / 32767.0)
    return ((db + 50) / 50).coerceIn(0.0, 1.0)
  }

  override fun interruptions(): Double = interruptionCount.toDouble()

  override fun discard(uri: String) {
    val path = android.net.Uri.parse(uri).path ?: return
    if (uri.startsWith("file://")) File(path).delete()
  }

  companion object : HybridAudioRecorderSpec.Companion {
    override fun constructor() = HybridAudioRecorder()
  }
}

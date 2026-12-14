package com.margelo.nitro.audio

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.graphics.drawable.Icon
import android.media.MediaMetadata
import android.media.session.MediaSession
import android.media.session.PlaybackState
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.util.Log
import com.margelo.nitro.renderer.AndroidHost
import java.lang.ref.WeakReference

/**
 * The system media controls for background voice and audio playback: one framework `MediaSession`
 * (notification, lock screen, headset and car buttons) and the `mediaPlayback` foreground service
 * that keeps the process alive while it plays. One player owns them at a time, the last opted-in
 * one that played. All session and service work runs on the main thread.
 */
internal object MediaControls {
  private const val TAG = "FlyckAudio"
  private const val CHANNEL = "flyck_audio_playback"
  const val NOTIFICATION_ID = 0x464c41 // "FLA"
  const val ACTION_PLAY = "dev.flyck.audio.PLAY"
  const val ACTION_PAUSE = "dev.flyck.audio.PAUSE"
  const val ACTION_FORWARD = "dev.flyck.audio.FORWARD"
  const val ACTION_BACKWARD = "dev.flyck.audio.BACKWARD"

  private val main = Handler(Looper.getMainLooper())
  private var owner: WeakReference<HybridAudioPlayer>? = null
  private var session: MediaSession? = null
  private var nowPlaying = NativeNowPlaying("", "", "")
  private var playing = false
  private var positionMs = 0L
  private var durationMs = 0L
  /** The running service, set by the service itself. */
  internal var service: FlyckAudioPlaybackService? = null

  private val context: Context
    get() = AndroidHost.context

  /** Whether the manifest declares the service and its permissions, as `flyck setup` writes them. */
  fun support(): NativeBackgroundSupport {
    if (Build.VERSION.SDK_INT < 26) return NativeBackgroundSupport.UNSUPPORTED
    val info =
      try {
        context.packageManager.getServiceInfo(ComponentName(context, FlyckAudioPlaybackService::class.java), 0)
      } catch (_: PackageManager.NameNotFoundException) {
        return NativeBackgroundSupport.NOTCONFIGURED
      }
    if (Build.VERSION.SDK_INT >= 29 &&
      info.foregroundServiceType and ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK == 0) {
      return NativeBackgroundSupport.NOTCONFIGURED
    }
    val needed = buildList {
      if (Build.VERSION.SDK_INT >= 28) add(Manifest.permission.FOREGROUND_SERVICE)
      if (Build.VERSION.SDK_INT >= 34) add(Manifest.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK)
    }
    return if (needed.all { context.checkSelfPermission(it) == PackageManager.PERMISSION_GRANTED }) {
      NativeBackgroundSupport.AVAILABLE
    } else {
      NativeBackgroundSupport.NOTCONFIGURED
    }
  }

  fun owns(player: HybridAudioPlayer) = synchronized(this) { owner?.get() === player }

  /** Hands the controls to `player` and shows its state. */
  fun claim(player: HybridAudioPlayer, info: NativeNowPlaying, playing: Boolean, positionMs: Long, durationMs: Long) {
    synchronized(this) { owner = WeakReference(player) }
    show(player, info, playing, positionMs, durationMs)
  }

  /** Updates what the controls show, if `player` owns them. */
  fun show(player: HybridAudioPlayer, info: NativeNowPlaying, playing: Boolean, positionMs: Long, durationMs: Long) {
    synchronized(this) {
      if (owner?.get() !== player) return
      nowPlaying = info
      this.playing = playing
      this.positionMs = positionMs
      this.durationMs = durationMs
    }
    main.post { refresh() }
  }

  /** Takes the controls down and stops the service if `player` owns them. */
  fun resign(player: HybridAudioPlayer) {
    synchronized(this) {
      val current = owner?.get()
      if (current != null && current !== player) return
      owner = null
    }
    main.post { if (!hasOwner()) tearDown() }
  }

  /** A press from the notification or the session, applied to the owner without holding this lock. */
  fun dispatch(command: NativeRemoteCommand, seekToMs: Long = 0) {
    val player = synchronized(this) { owner?.get() } ?: return
    player.remote(command, seekToMs.toDouble())
  }

  private fun refresh() {
    val snapshot = synchronized(this) { if (owner?.get() == null) null else Triple(nowPlaying, playing, positionMs) }
    if (snapshot == null) return tearDown()
    val (info, playing, position) = snapshot
    val session = session ?: createSession().also { session = it }
    session.setMetadata(
      MediaMetadata.Builder()
        .apply {
          if (info.title.isNotEmpty()) putString(MediaMetadata.METADATA_KEY_TITLE, info.title)
          if (info.artist.isNotEmpty()) putString(MediaMetadata.METADATA_KEY_ARTIST, info.artist)
          if (info.album.isNotEmpty()) putString(MediaMetadata.METADATA_KEY_ALBUM, info.album)
        }
        .putLong(MediaMetadata.METADATA_KEY_DURATION, durationMs)
        .build()
    )
    session.setPlaybackState(
      PlaybackState.Builder()
        .setActions(
          PlaybackState.ACTION_PLAY or PlaybackState.ACTION_PAUSE or PlaybackState.ACTION_PLAY_PAUSE or
            PlaybackState.ACTION_SEEK_TO or PlaybackState.ACTION_FAST_FORWARD or PlaybackState.ACTION_REWIND
        )
        .addCustomAction(ACTION_BACKWARD, "Back", android.R.drawable.ic_media_rew)
        .addCustomAction(ACTION_FORWARD, "Forward", android.R.drawable.ic_media_ff)
        .setState(if (playing) PlaybackState.STATE_PLAYING else PlaybackState.STATE_PAUSED, position, if (playing) 1f else 0f)
        .build()
    )
    session.isActive = true
    val notification = notification(context, session)
    val service = service
    if (playing) {
      try {
        if (service == null) {
          context.startForegroundService(Intent(context, FlyckAudioPlaybackService::class.java))
        } else {
          service.promote(notification)
        }
      } catch (error: RuntimeException) {
        // Android 12+ refuses to start a foreground service from the background, such as a
        // resume from a headset while the process was cached. Playback goes on without it.
        Log.w(TAG, "Could not keep playback in the foreground.", error)
      }
    } else {
      service?.demote()
      if (Build.VERSION.SDK_INT >= 26) manager().notify(NOTIFICATION_ID, notification)
    }
  }

  private fun tearDown() {
    service?.let {
      it.demote(remove = true)
      it.stopSelf()
    }
    if (Build.VERSION.SDK_INT >= 26) manager().cancel(NOTIFICATION_ID)
    session?.let {
      it.isActive = false
      it.release()
    }
    session = null
  }

  private fun createSession(): MediaSession =
    MediaSession(context, TAG).apply {
      setCallback(
        object : MediaSession.Callback() {
          override fun onPlay() = dispatch(NativeRemoteCommand.PLAY)
          override fun onPause() = dispatch(NativeRemoteCommand.PAUSE)
          override fun onStop() = dispatch(NativeRemoteCommand.PAUSE)
          override fun onSeekTo(pos: Long) = dispatch(NativeRemoteCommand.SEEK, pos)
          override fun onFastForward() = dispatch(NativeRemoteCommand.SKIPFORWARD)
          override fun onRewind() = dispatch(NativeRemoteCommand.SKIPBACKWARD)
          override fun onCustomAction(action: String, extras: android.os.Bundle?) {
            when (action) {
              ACTION_FORWARD -> dispatch(NativeRemoteCommand.SKIPFORWARD)
              ACTION_BACKWARD -> dispatch(NativeRemoteCommand.SKIPBACKWARD)
            }
          }
        },
        main,
      )
    }

  private fun manager() = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

  /** The media notification: title, artist and back, play or pause and forward. */
  fun notification(context: Context, session: MediaSession? = this.session): Notification {
    val (info, playing) = synchronized(this) { nowPlaying to playing }
    val builder =
      if (Build.VERSION.SDK_INT >= 26) {
        val channel = NotificationChannel(CHANNEL, "Playback", NotificationManager.IMPORTANCE_LOW)
        channel.setShowBadge(false)
        (context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).createNotificationChannel(channel)
        Notification.Builder(context, CHANNEL)
      } else {
        @Suppress("DEPRECATION") Notification.Builder(context)
      }
    fun action(icon: Int, title: String, action: String, code: Int) =
      Notification.Action.Builder(
        Icon.createWithResource(context, icon),
        title,
        PendingIntent.getService(
          context,
          code,
          Intent(context, FlyckAudioPlaybackService::class.java).setAction(action),
          PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        ),
      ).build()
    val style = Notification.MediaStyle().setShowActionsInCompactView(0, 1, 2)
    session?.let { style.setMediaSession(it.sessionToken) }
    val launch = context.packageManager.getLaunchIntentForPackage(context.packageName)
    return builder
      .setSmallIcon(context.applicationInfo.icon.takeIf { it != 0 } ?: android.R.drawable.ic_media_play)
      .setContentTitle(info.title.ifEmpty { context.applicationInfo.loadLabel(context.packageManager) })
      .setContentText(info.artist.ifEmpty { null })
      .setVisibility(Notification.VISIBILITY_PUBLIC)
      .setOngoing(playing)
      .setShowWhen(false)
      .setStyle(style)
      .addAction(action(android.R.drawable.ic_media_rew, "Back", ACTION_BACKWARD, 1))
      .addAction(
        if (playing) {
          action(android.R.drawable.ic_media_pause, "Pause", ACTION_PAUSE, 2)
        } else {
          action(android.R.drawable.ic_media_play, "Play", ACTION_PLAY, 3)
        }
      )
      .addAction(action(android.R.drawable.ic_media_ff, "Forward", ACTION_FORWARD, 4))
      .apply {
        if (launch != null)
          setContentIntent(PendingIntent.getActivity(context, 0, launch, PendingIntent.FLAG_IMMUTABLE))
      }
      .build()
  }

  /** Whether a player still owns the controls, for a service that starts after it let go. */
  fun hasOwner() = synchronized(this) { owner?.get() != null }
  fun isPlaying() = synchronized(this) { playing && owner?.get() != null }
}

/**
 * Keeps the process in the foreground while an opted-in player plays, with the media notification.
 * `flyck setup` declares it with `android:foregroundServiceType="mediaPlayback"`.
 */
class FlyckAudioPlaybackService : Service() {
  override fun onBind(intent: Intent?): IBinder? = null

  override fun onCreate() {
    super.onCreate()
    MediaControls.service = this
  }

  override fun onDestroy() {
    if (MediaControls.service === this) MediaControls.service = null
    super.onDestroy()
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    when (intent?.action) {
      MediaControls.ACTION_PLAY -> MediaControls.dispatch(NativeRemoteCommand.PLAY)
      MediaControls.ACTION_PAUSE -> MediaControls.dispatch(NativeRemoteCommand.PAUSE)
      MediaControls.ACTION_FORWARD -> MediaControls.dispatch(NativeRemoteCommand.SKIPFORWARD)
      MediaControls.ACTION_BACKWARD -> MediaControls.dispatch(NativeRemoteCommand.SKIPBACKWARD)
      else -> {
        // Started with startForegroundService: it must go to the foreground at once, even when the
        // player let go in the meantime, and then stop.
        promote(MediaControls.notification(this))
        if (!MediaControls.hasOwner()) {
          demote(remove = true)
          stopSelf()
        } else if (!MediaControls.isPlaying()) {
          // A pause may have arrived while Android was starting this service.
          demote()
        }
      }
    }
    return START_NOT_STICKY
  }

  /** The app was swiped away: stop, rather than play on with no screen to return to. */
  override fun onTaskRemoved(rootIntent: Intent?) {
    MediaControls.dispatch(NativeRemoteCommand.PAUSE)
    demote(remove = true)
    stopSelf()
    super.onTaskRemoved(rootIntent)
  }

  internal fun promote(notification: Notification) {
    if (Build.VERSION.SDK_INT >= 29) {
      startForeground(MediaControls.NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
    } else {
      startForeground(MediaControls.NOTIFICATION_ID, notification)
    }
  }

  /** Leaves the foreground; the paused notification stays unless `remove`. */
  internal fun demote(remove: Boolean = false) {
    if (Build.VERSION.SDK_INT >= 24) {
      stopForeground(if (remove) STOP_FOREGROUND_REMOVE else STOP_FOREGROUND_DETACH)
    } else {
      @Suppress("DEPRECATION") stopForeground(remove)
    }
  }
}

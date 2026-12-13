package com.margelo.nitro.flyck_activity

import com.margelo.nitro.core.Promise
import com.margelo.nitro.flyck.*

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Intent
import android.net.Uri
import android.os.Build
import org.json.JSONObject
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callAndForget
import androidx.core.content.pm.ShortcutInfoCompat
import androidx.core.content.pm.ShortcutManagerCompat
import androidx.core.graphics.drawable.IconCompat
import com.margelo.nitro.renderer.AndroidHost

class HybridRouterActivity : HybridRouterActivitySpec() {
  override fun setShortcuts(shortcuts: Array<AppShortcut>) {
    val context = AndroidHost.context
    val launch = context.packageManager.getLaunchIntentForPackage(context.packageName)?.component ?: return
    val items =
      shortcuts.map { shortcut ->
        val intent =
          Intent(FlyckActivity.SHORTCUT_ACTION)
            .setComponent(launch)
            .putExtra(FlyckActivity.HREF_EXTRA, shortcut.href)
            .putExtra(FlyckActivity.TOKEN_EXTRA, InstallToken.value(context))
        val builder =
          ShortcutInfoCompat.Builder(context, shortcut.id).setShortLabel(shortcut.title).setIntent(intent)
        shortcut.subtitle?.let { builder.setLongLabel(it) }
        val icon = shortcut.icon?.let { context.resources.getIdentifier(it, "drawable", context.packageName) }
        if (icon != null && icon != 0) builder.setIcon(IconCompat.createWithResource(context, icon))
        builder.build()
      }
    ShortcutManagerCompat.setDynamicShortcuts(context, items)
  }

  /** Android has no Handoff or activity index; nothing is published. */
  override fun setUserActivity(windowId: String, options: UserActivityOptions?) = Unit

  /** Widgets read what the app writes here; `flyck setup` names it in the manifest. */
  override fun setWidgetData(key: String, json: String) {
    AndroidHost.context.getSharedPreferences(WIDGET_PREFERENCES, android.content.Context.MODE_PRIVATE)
      .edit()
      .putString(key, json)
      .apply()
  }

  override fun getWidgetData(key: String): String? =
    AndroidHost.context.getSharedPreferences(WIDGET_PREFERENCES, android.content.Context.MODE_PRIVATE)
      .getString(key, null)

  /** The class names of the app's widget receivers with at least one widget on a home screen. */
  override fun installedWidgetKinds(): Promise<Array<String>> = Promise.async {
    val context = AndroidHost.context
    val manager = AppWidgetManager.getInstance(context)
    manager.getInstalledProvidersForPackage(context.packageName, null)
      .filter { manager.getAppWidgetIds(ComponentName(context, it.provider.className)).isNotEmpty() }
      .map { it.provider.shortClassName.substringAfterLast('.') }
      .distinct()
      .toTypedArray()
  }

  /** Sends the update broadcast to the app's widget providers, or to those whose class is named `kind`. */
  override fun reloadWidgets(kind: String?) {
    val context = AndroidHost.context
    val manager = AppWidgetManager.getInstance(context)
    for (provider in manager.getInstalledProvidersForPackage(context.packageName, null)) {
      if (kind != null && provider.provider.shortClassName.substringAfterLast('.') != kind) continue
      val ids = manager.getAppWidgetIds(ComponentName(context, provider.provider.className))
      if (ids.isEmpty()) continue
      val intent =
        Intent(AppWidgetManager.ACTION_APPWIDGET_UPDATE)
          .setComponent(provider.provider)
          .putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids)
      context.sendBroadcast(intent)
    }
  }

  /**
   * A Live Update: an ongoing notification showing the state's `title`, `text` and `progress`
   * (0–100), progress-style on Android 16. `island` asks for promotion (the status-bar chip,
   * showing `short` or the `endsAt` countdown); `notification` posts the same notification
   * without asking.
   */
  override fun startLiveActivity(
    name: String,
    stateJson: String,
    fields: LiveActivityFields,
    url: String?,
    presentation: LivePresentation,
  ): String {
    // Without notification permission (or with the app's notifications turned off) nothing would
    // show; fail like the docs say instead of returning an id for an invisible update.
    check(notifications().areNotificationsEnabled()) { "Notifications are disabled for this app; a Live Update cannot be shown." }
    val id = java.util.UUID.randomUUID().toString()
    val activity = synchronized(LOCK) {
      val store = store()
      val notificationId = store.getInt(NEXT_ID_KEY, FIRST_NOTIFICATION_ID)
      val activity = LiveActivity(name, notificationId, url, presentation == LivePresentation.ISLAND)
      store.edit().putInt(NEXT_ID_KEY, notificationId + 1).putString(id, activity.toJson()).apply()
      activity
    }
    post(id, activity, fields)
    return id
  }

  override fun updateLiveActivity(id: String, stateJson: String, fields: LiveActivityFields) {
    val activity = load(id) ?: return
    post(id, activity, fields)
  }

  /** Works after process death: the id → notification mapping lives in shared preferences. */
  override fun endLiveActivity(id: String) {
    val activity = synchronized(LOCK) {
      val store = store()
      val activity = store.getString(id, null)?.let(LiveActivity::fromJson)
      store.edit().remove(id).apply()
      activity
    } ?: return
    notifications().cancel(activity.notificationId)
    report(id, LiveSurface.NONE)
    synchronized(LOCK) { posted.remove(id) }
  }

  /**
   * What the shade has for the activity: promoted (`FLAG_PROMOTED_ONGOING`) is `island`, posted
   * is `notification`, gone (dismissed, ended or never shown) is `none`. Just after a post the
   * system may not list it yet, so until then it is what the post expected.
   */
  override fun liveActivitySurface(id: String): LiveSurface {
    val activity = load(id) ?: return LiveSurface.NONE
    val active = notifications().activeNotifications.firstOrNull { it.id == activity.notificationId }
    val surface =
      if (active != null) {
        if (Build.VERSION.SDK_INT >= 36 && (active.notification.flags and Notification.FLAG_PROMOTED_ONGOING) != 0) LiveSurface.ISLAND
        else LiveSurface.NOTIFICATION
      } else {
        val last = synchronized(LOCK) { posted[id] }
        if (last != null && android.os.SystemClock.elapsedRealtime() - last.at < LIST_DELAY_MS) last.expected else LiveSurface.NONE
      }
    report(id, surface)
    return surface
  }

  override fun addLiveActivityListener(listener: Callback<(id: String, surface: LiveSurface) -> Unit>): LiveActivitySubscription {
    val key = Any()
    synchronized(LOCK) { listeners[key] = { id, surface -> listener.callAndForget(id, surface) } }
    // Also removed when this runtime closes, so a reload leaves no listener behind.
    val dispose = RuntimeListeners.add { synchronized(LOCK) { listeners.remove(key) } }
    val remove: Callback<() -> Unit> = Callback.native { dispose() }
    return LiveActivitySubscription(remove)
  }

  override fun canPromoteLiveActivities(): Boolean {
    if (Build.VERSION.SDK_INT < 36) return false
    val manager = notifications()
    return manager.areNotificationsEnabled() && manager.canPostPromotedNotifications()
  }

  /** The app's promotion switch on Android 16+, its notification settings before. */
  override fun openLiveActivitySettings() {
    val context = AndroidHost.context
    val action =
      if (Build.VERSION.SDK_INT >= 36) android.provider.Settings.ACTION_APP_NOTIFICATION_PROMOTION_SETTINGS
      else android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS
    val intent =
      Intent(action)
        .putExtra(android.provider.Settings.EXTRA_APP_PACKAGE, context.packageName)
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    context.startActivity(intent)
  }

  private fun post(id: String, activity: LiveActivity, fields: LiveActivityFields) {
    val context = AndroidHost.context
    val manager = notifications()
    if (manager.getNotificationChannel(CHANNEL) == null) {
      manager.createNotificationChannel(NotificationChannel(CHANNEL, "Live updates", NotificationManager.IMPORTANCE_DEFAULT))
    }
    val icon =
      fields.icon?.let { context.resources.getIdentifier(it, "drawable", context.packageName) }?.takeIf { it != 0 }
        ?: notificationSmallIcon(context, android.R.drawable.stat_notify_sync)
    val builder =
      Notification.Builder(context, CHANNEL)
        .setSmallIcon(icon)
        .setContentTitle(fields.title ?: activity.name)
        .setContentText(fields.text ?: "")
        .setOngoing(true)
        .setOnlyAlertOnce(true)
    if (activity.url != null) {
      val open = Intent(Intent.ACTION_VIEW, Uri.parse(activity.url)).setPackage(context.packageName)
      builder.setContentIntent(
        PendingIntent.getActivity(context, activity.notificationId, open, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
      )
    }
    // A countdown: the notification time plus a chronometer counting down to it, which the chip
    // shows when there is no short text.
    fields.endsAt?.let { endsAt ->
      builder.setWhen(endsAt.toLong()).setShowWhen(true).setUsesChronometer(true).setChronometerCountDown(true)
    }
    val progress = fields.progress?.toInt()?.coerceIn(0, 100)
    if (Build.VERSION.SDK_INT >= 36) {
      fields.shortText?.let { builder.setShortCriticalText(it) }
      val style = Notification.ProgressStyle()
      if (progress != null) style.setProgress(progress) else style.setProgressIndeterminate(true)
      builder.setStyle(style)
      // The promoted-ongoing request as its extra; the SDK 36 builder has no setter for it.
      if (activity.promote) builder.addExtras(android.os.Bundle().apply { putBoolean(REQUEST_PROMOTED_ONGOING, true) })
    } else if (progress != null) {
      builder.setProgress(100, progress, false)
    }
    val notification = builder.build()
    val expected =
      if (
        activity.promote &&
          Build.VERSION.SDK_INT >= 36 &&
          manager.canPostPromotedNotifications() &&
          notification.hasPromotableCharacteristics()
      ) LiveSurface.ISLAND
      else LiveSurface.NOTIFICATION
    synchronized(LOCK) { posted[id] = Posted(expected, android.os.SystemClock.elapsedRealtime()) }
    manager.notify(activity.notificationId, notification)
    report(id, expected)
  }

  /** Tells the listeners when the activity's surface differs from the one last told. */
  private fun report(id: String, surface: LiveSurface) {
    val receivers = synchronized(LOCK) {
      if (reported[id] == surface) return
      if (surface == LiveSurface.NONE) reported.remove(id) else reported[id] = surface
      listeners.values.toList()
    }
    for (receive in receivers) receive(id, surface)
  }

  private fun notifications() =
    AndroidHost.context.getSystemService(NotificationManager::class.java)

  private fun store() = AndroidHost.context.getSharedPreferences(LIVE_PREFERENCES, android.content.Context.MODE_PRIVATE)

  private fun load(id: String) = synchronized(LOCK) { store().getString(id, null)?.let(LiveActivity::fromJson) }

  private data class Posted(val expected: LiveSurface, val at: Long)

  private data class LiveActivity(val name: String, val notificationId: Int, val url: String?, val promote: Boolean) {
    fun toJson(): String =
      JSONObject()
        .put("name", name)
        .put("notificationId", notificationId)
        .put("url", url ?: JSONObject.NULL)
        .put("promote", promote)
        .toString()

    companion object {
      fun fromJson(json: String): LiveActivity? = runCatching {
        val value = JSONObject(json)
        LiveActivity(
          value.getString("name"),
          value.getInt("notificationId"),
          if (value.isNull("url")) null else value.getString("url"),
          // Activities stored before presentations existed all asked for promotion.
          value.optBoolean("promote", true),
        )
      }.getOrNull()
    }
  }

  companion object : HybridRouterActivitySpec.Companion {
    const val WIDGET_PREFERENCES = "flyck.widgets"
    private const val CHANNEL = "flyck.live-updates"
    /** `Notification.EXTRA_REQUEST_PROMOTED_ONGOING`, which Android 16 reads for Live Updates. */
    private const val REQUEST_PROMOTED_ONGOING = "android.requestPromotedOngoing"
    private const val LIVE_PREFERENCES = "flyck.live-updates"
    private const val NEXT_ID_KEY = "__next_notification_id"
    private const val FIRST_NOTIFICATION_ID = 7000
    /** How long after a post the shade may not list the notification yet. */
    private const val LIST_DELAY_MS = 2_000L
    private val LOCK = Any()
    private val posted = HashMap<String, Posted>()
    private val reported = HashMap<String, LiveSurface>()
    private val listeners = HashMap<Any, (String, LiveSurface) -> Unit>()

    override fun constructor() = HybridRouterActivity()
  }
}

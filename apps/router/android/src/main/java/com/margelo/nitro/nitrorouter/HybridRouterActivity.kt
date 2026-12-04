package com.margelo.nitro.nitrorouter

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
          Intent(NitroRouterActivity.SHORTCUT_ACTION)
            .setComponent(launch)
            .putExtra(NitroRouterActivity.HREF_EXTRA, shortcut.href)
            .putExtra(NitroRouterActivity.TOKEN_EXTRA, InstallToken.value(context))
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

  /** Widgets read what the app writes here; `nitro-router setup` names it in the manifest. */
  override fun setWidgetData(key: String, json: String) {
    AndroidHost.context.getSharedPreferences(WIDGET_PREFERENCES, android.content.Context.MODE_PRIVATE)
      .edit()
      .putString(key, json)
      .apply()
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
   * (0–100), progress-style and promoted on Android 16, plain ongoing before it.
   */
  override fun startLiveActivity(name: String, stateJson: String, url: String?): String {
    val id = "$name-${System.currentTimeMillis()}"
    synchronized(liveActivities) { liveActivities[id] = LiveActivity(name, nextNotificationId++, url) }
    post(id, stateJson)
    return id
  }

  override fun updateLiveActivity(id: String, stateJson: String) = post(id, stateJson)

  override fun endLiveActivity(id: String) {
    val activity = synchronized(liveActivities) { liveActivities.remove(id) } ?: return
    notifications().cancel(activity.notificationId)
  }

  private fun post(id: String, stateJson: String) {
    val activity = synchronized(liveActivities) { liveActivities[id] } ?: return
    val context = AndroidHost.context
    val manager = notifications()
    if (manager.getNotificationChannel(CHANNEL) == null) {
      manager.createNotificationChannel(NotificationChannel(CHANNEL, "Live updates", NotificationManager.IMPORTANCE_DEFAULT))
    }
    val state = JSONObject(stateJson)
    val builder =
      Notification.Builder(context, CHANNEL)
        // An app without android:icon reports 0, which the system rejects, so fall back to a system icon.
        .setSmallIcon(context.applicationInfo.icon.takeIf { it != 0 } ?: android.R.drawable.stat_notify_sync)
        .setContentTitle(state.optString("title", activity.name))
        .setContentText(state.optString("text", ""))
        .setOngoing(true)
        .setOnlyAlertOnce(true)
    if (activity.url != null) {
      val open = Intent(Intent.ACTION_VIEW, Uri.parse(activity.url)).setPackage(context.packageName)
      builder.setContentIntent(
        PendingIntent.getActivity(context, activity.notificationId, open, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
      )
    }
    val progress = if (state.has("progress")) state.optInt("progress").coerceIn(0, 100) else null
    if (Build.VERSION.SDK_INT >= 36) {
      val style = Notification.ProgressStyle()
      if (progress != null) style.setProgress(progress) else style.setProgressIndeterminate(true)
      // The promoted-ongoing request as its extra, which compiles against SDKs older than 36.
      builder.setStyle(style).addExtras(android.os.Bundle().apply { putBoolean(REQUEST_PROMOTED_ONGOING, true) })
    } else if (progress != null) {
      builder.setProgress(100, progress, false)
    }
    manager.notify(activity.notificationId, builder.build())
  }

  private fun notifications() =
    AndroidHost.context.getSystemService(NotificationManager::class.java)

  private data class LiveActivity(val name: String, val notificationId: Int, val url: String?)

  companion object : HybridRouterActivitySpec.Companion {
    const val WIDGET_PREFERENCES = "nitro-router.widgets"
    private const val CHANNEL = "nitro-router.live-updates"
    /** `Notification.EXTRA_REQUEST_PROMOTED_ONGOING`, which Android 16 reads for Live Updates. */
    private const val REQUEST_PROMOTED_ONGOING = "android.requestPromotedOngoing"
    private val liveActivities = mutableMapOf<String, LiveActivity>()
    private var nextNotificationId = 7000

    override fun constructor() = HybridRouterActivity()
  }
}

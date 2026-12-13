package com.margelo.nitro.flyck_notifications

import com.margelo.nitro.flyck.*

import android.Manifest
import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Looper
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.RemoteInput
import androidx.core.content.ContextCompat
import java.util.Calendar
import org.json.JSONArray
import org.json.JSONObject

/**
 * Local notifications: requests are kept as JSON in shared preferences, an `AlarmManager` alarm
 * wakes `NotificationAlarmReceiver` at the trigger time, and the receiver posts the notification
 * on its channel. Channels come from the file `flyck setup` writes from app.json.
 */
internal object LocalNotifications {
  private const val PREFERENCES = "flyck.notifications"
  private const val CHANNELS_RESOURCE = "flyck_notifications"
  private const val DEFAULT_CHANNEL = "default"
  /** The intent action a notification tap or action button opens the app with. */
  const val OPEN_ACTION = "dev.flyck.NOTIFICATION"
  const val ID_EXTRA = "notificationId"
  const val URL_EXTRA = "url"
  const val ACTION_EXTRA = "actionId"
  const val REPLY_KEY = "reply"
  const val CONVERSATION_EXTRA = "conversationId"
  // notifications-routing — begin
  const val DATA_EXTRA = "data"
  // notifications-routing — end

  private fun preferences(context: Context) =
    context.applicationContext.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE)

  /** Creates the channels `setup` declared, or a default one; returns the first channel's id. */
  fun ensureChannels(context: Context): String {
    val manager = context.getSystemService(NotificationManager::class.java)
    val declared = declaredChannels(context)
    val channels = declared.ifEmpty { listOf(NotificationChannel(DEFAULT_CHANNEL, "Notifications", NotificationManager.IMPORTANCE_DEFAULT)) }
    for (channel in channels) manager.createNotificationChannel(channel)
    return channels.first().id
  }

  private fun declaredChannels(context: Context): List<NotificationChannel> {
    // Looked up by name, which keeps the file in release builds that shrink resources.
    val id = context.resources.getIdentifier(CHANNELS_RESOURCE, "raw", context.packageName)
    if (id == 0) return emptyList()
    val text = context.resources.openRawResource(id).bufferedReader().use { it.readText() }
    val list = JSONObject(text).optJSONArray("channels") ?: return emptyList()
    return (0 until list.length()).map { index ->
      val entry = list.getJSONObject(index)
      val importance =
        when (entry.optString("importance")) {
          "min" -> NotificationManager.IMPORTANCE_MIN
          "low" -> NotificationManager.IMPORTANCE_LOW
          "high" -> NotificationManager.IMPORTANCE_HIGH
          else -> NotificationManager.IMPORTANCE_DEFAULT
        }
      NotificationChannel(entry.getString("id"), entry.getString("name"), importance).apply {
        if (entry.has("description")) description = entry.getString("description")
      }
    }
  }

  fun schedule(context: Context, request: NativeNotificationRequest) {
    val json = toJson(context, request)
    preferences(context).edit().putString(request.id, json.toString()).apply()
    val at = nextTime(json)
    if (at == null) deliver(context, request.id) else setAlarm(context, request.id, at)
  }

  /**
   * Sets every stored request's alarm again after a reboot or an app update cleared them. A
   * one-shot whose time passed meanwhile is posted now; a daily one moves to its next time.
   */
  fun restore(context: Context) {
    val now = System.currentTimeMillis()
    for (id in preferences(context).all.keys) {
      val text = preferences(context).getString(id, null) ?: continue
      val at = nextTime(JSONObject(text))
      if (at == null || at <= now) deliver(context, id) else setAlarm(context, id, at)
    }
  }

  fun cancel(context: Context, id: String) {
    preferences(context).edit().remove(id).apply()
    ConversationNotifications.forget(context, id)
    context.getSystemService(AlarmManager::class.java).cancel(alarmIntent(context, id))
    NotificationManagerCompat.from(context).cancel(id, 0)
  }

  /** Posts the stored request `id`, then sets its next daily alarm or forgets it. */
  fun deliver(context: Context, id: String) {
    val text = preferences(context).getString(id, null) ?: return
    val request = JSONObject(text)
    // notifications-routing — begin
    present(context, id, request)
    // notifications-routing — end
    if (request.has("dailyHour")) {
      setAlarm(context, id, nextTime(request)!!)
    } else {
      preferences(context).edit().remove(id).apply()
    }
  }

  // notifications-routing — begin
  /** Posts a notification now, as a push arriving: in the foreground, the app decides how it shows. */
  fun showPush(
    context: Context,
    title: String,
    body: String?,
    url: String?,
    data: String,
    conversation: JSONObject? = null,
    id: String? = null,
    view: String? = null,
  ) {
    val request = JSONObject().put("title", title).put("data", data)
    body?.let { request.put("body", it) }
    url?.let { request.put("url", it) }
    conversation?.let { request.put("conversation", it) }
    view?.let { request.put("view", it) }
    present(context, id ?: "flyck-push-${System.currentTimeMillis()}", request)
  }

  private fun present(context: Context, id: String, request: JSONObject) {
    val url = request.optString("url").ifEmpty { null }
    val data = request.optString("data").ifEmpty { "{}" }
    val conversationId = request.optJSONObject("conversation")?.optString("id")
    ForegroundNotifications.present(
      id,
      request.getString("title"),
      request.optString("body").ifEmpty { null },
      url,
      data,
      conversationId,
    ) {
      post(context, id, request)
    }
  }

  /** Posts a conversation notification again without sound or a heads-up, as after a reply. */
  fun repost(context: Context, id: String, request: JSONObject) = post(context, id, request, silent = true)
  // notifications-routing — end

  private fun post(context: Context, id: String, request: JSONObject, silent: Boolean = false) {
    if (Build.VERSION.SDK_INT >= 33 &&
      ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
    ) {
      return
    }
    // react-notifications — begin
    // A custom view's images load before it posts, never on the main thread. A conversation
    // notification keeps the conversation style, which a custom view would replace.
    val view = if (request.has("conversation")) null else NotificationViews.parse(request.optString("view"))
    if (view != null && NotificationViews.imageUrls(view).isNotEmpty() && Looper.myLooper() == Looper.getMainLooper()) {
      NotificationViews.executor.execute {
        post(context, id, request, silent, view, NotificationViews.loadImages(context, view))
      }
      return
    }
    post(context, id, request, silent, view, if (view == null) emptyMap() else NotificationViews.loadImages(context, view))
  }

  private fun post(
    context: Context,
    id: String,
    request: JSONObject,
    silent: Boolean,
    view: NotificationViews.View?,
    images: Map<String, android.graphics.Bitmap>,
  ) {
    // react-notifications — end
    val fallback = ensureChannels(context)
    val channel = request.optString("channel").ifEmpty { fallback }
    val url = request.optString("url").ifEmpty { null }
    val conversationId = request.optJSONObject("conversation")?.optString("id")
    val builder =
      NotificationCompat.Builder(context, channel)
        .setSmallIcon(notificationSmallIcon(context, android.R.drawable.ic_dialog_info))
        .setContentTitle(request.getString("title"))
        .setAutoCancel(true)
        .setContentIntent(
          openIntent(context, id, url, null, mutable = false, data = request.optString("data"), conversationId = conversationId),
        )
    request.optString("body").ifEmpty { null }?.let { builder.setContentText(it) }
    if (request.has("badge")) builder.setNumber(request.getInt("badge"))
    // react-notifications — begin
    if (view != null) {
      val expanded = view.expanded?.let { NotificationViews.build(context, it, view, images) }
      val collapsed = view.collapsed?.let { NotificationViews.build(context, it, view, images) }
      if (expanded != null || collapsed != null) {
        // Android 12 and later draw the app icon, name, time and chevron around the custom view.
        builder.setStyle(NotificationCompat.DecoratedCustomViewStyle())
        expanded?.let { builder.setCustomBigContentView(it) }
        collapsed?.let { builder.setCustomContentView(it) }
      }
    }
    // react-notifications — end
    val actions = request.optJSONArray("actions") ?: JSONArray()
    for (index in 0 until actions.length()) {
      val action = actions.getJSONObject(index)
      val actionId = action.getString("id")
      val textInput = action.optBoolean("textInput")
      val pending =
        openIntent(context, id, url, actionId, mutable = textInput, data = request.optString("data"), conversationId = conversationId)
      val button = NotificationCompat.Action.Builder(0, action.getString("title"), pending)
      if (textInput) {
        button.addRemoteInput(RemoteInput.Builder(REPLY_KEY).setLabel(action.optString("placeholder")).build())
        // Lets Android Auto, Wear OS and the system's smart replies know this action replies.
        if (conversationId != null) button.setSemanticAction(NotificationCompat.Action.SEMANTIC_ACTION_REPLY)
      }
      builder.addAction(button.build())
    }
    if (conversationId != null) {
      ConversationNotifications.post(context, id, request, builder, silent)
      return
    }
    NotificationManagerCompat.from(context).notify(id, 0, builder.build())
  }

  /** Opens the app's launcher activity with the notification's id, URL and chosen action. */
  private fun openIntent(
    context: Context,
    id: String,
    url: String?,
    actionId: String?,
    mutable: Boolean,
    data: String = "",
    conversationId: String? = null,
  ): PendingIntent {
    val launch = context.packageManager.getLaunchIntentForPackage(context.packageName)?.component
    val intent =
      Intent(OPEN_ACTION)
        .setComponent(launch)
        .setData(Uri.parse("flyck-notification:$id${actionId?.let { "#$it" } ?: ""}"))
        .putExtra(ID_EXTRA, id)
        .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP)
    if (url != null) intent.putExtra(URL_EXTRA, url)
    if (actionId != null) intent.putExtra(ACTION_EXTRA, actionId)
    if (conversationId != null) intent.putExtra(CONVERSATION_EXTRA, conversationId)
    // notifications-routing — begin
    if (data.isNotEmpty()) intent.putExtra(DATA_EXTRA, data)
    // The activity is exported; the install's secret shows the intent came from this app.
    intent.putExtra(FlyckActivity.TOKEN_EXTRA, InstallToken.value(context))
    // notifications-routing — end
    // A reply action's text is added to the intent, so it must stay mutable; it names its component.
    val flags = PendingIntent.FLAG_UPDATE_CURRENT or (if (mutable) PendingIntent.FLAG_MUTABLE else PendingIntent.FLAG_IMMUTABLE)
    return PendingIntent.getActivity(context, 0, intent, flags)
  }

  private fun alarmIntent(context: Context, id: String): PendingIntent {
    val intent =
      Intent(context, NotificationAlarmReceiver::class.java)
        .setData(Uri.parse("flyck-alarm:$id"))
        .putExtra(ID_EXTRA, id)
    return PendingIntent.getBroadcast(context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }

  private fun setAlarm(context: Context, id: String, at: Long) {
    val alarms = context.getSystemService(AlarmManager::class.java)
    val pending = alarmIntent(context, id)
    // Exact alarms need a permission the app may not hold; otherwise the system may delay it a little.
    if (Build.VERSION.SDK_INT < 31 || alarms.canScheduleExactAlarms()) {
      alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pending)
    } else {
      alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pending)
    }
  }

  /** The next time a stored request fires, or null to show it now. */
  private fun nextTime(request: JSONObject): Long? {
    val now = System.currentTimeMillis()
    return when {
      request.has("seconds") -> {
        // Fixed when scheduled, so a daily or delayed alarm set again later keeps its time.
        if (!request.has("fireAt")) request.put("fireAt", now + (request.getDouble("seconds") * 1000).toLong())
        request.getLong("fireAt")
      }
      request.has("at") -> request.getDouble("at").toLong()
      request.has("dailyHour") -> {
        val next = Calendar.getInstance()
        next.set(Calendar.HOUR_OF_DAY, request.getInt("dailyHour"))
        next.set(Calendar.MINUTE, request.optInt("dailyMinute", 0))
        next.set(Calendar.SECOND, 0)
        next.set(Calendar.MILLISECOND, 0)
        if (next.timeInMillis <= now) next.add(Calendar.DAY_OF_YEAR, 1)
        next.timeInMillis
      }
      else -> null
    }
  }

  private fun toJson(context: Context, request: NativeNotificationRequest): JSONObject {
    val json = JSONObject().put("title", request.title)
    request.body?.let { json.put("body", it) }
    request.url?.let { json.put("url", it) }
    request.at?.let { json.put("at", it) }
    request.seconds?.let {
      json.put("seconds", it)
      json.put("fireAt", System.currentTimeMillis() + (it * 1000).toLong())
    }
    request.dailyHour?.let { json.put("dailyHour", it.toInt()) }
    request.dailyMinute?.let { json.put("dailyMinute", it.toInt()) }
    request.channel?.let { json.put("channel", it) }
    request.badge?.let { json.put("badge", it.toInt()) }
    request.conversation?.let { json.put("conversation", ConversationNotifications.conversationJson(it, context)) }
    // react-notifications — begin
    request.kind?.let { json.put("kind", it) }
    request.view?.let { json.put("view", it) }
    // react-notifications — end
    val actions = JSONArray()
    for (action in request.actions) {
      val entry = JSONObject().put("id", action.id).put("title", action.title).put("textInput", action.textInput)
      action.placeholder?.let { entry.put("placeholder", it) }
      action.buttonTitle?.let { entry.put("buttonTitle", it) }
      actions.put(entry)
    }
    return json.put("actions", actions)
  }
}

/** Restores scheduled notifications after a reboot or app update; `setup` declares it in the manifest. */
class NotificationBootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != Intent.ACTION_BOOT_COMPLETED && intent.action != Intent.ACTION_MY_PACKAGE_REPLACED) return
    LocalNotifications.restore(context)
  }
}

/** Posts a scheduled local notification when its alarm fires; `setup` declares it in the manifest. */
class NotificationAlarmReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val id = intent.getStringExtra(LocalNotifications.ID_EXTRA) ?: return
    // Off the main thread, so a custom view's images load before the process may stop.
    val result = goAsync()
    NotificationViews.executor.execute {
      try {
        LocalNotifications.deliver(context, id)
      } finally {
        result.finish()
      }
    }
  }
}

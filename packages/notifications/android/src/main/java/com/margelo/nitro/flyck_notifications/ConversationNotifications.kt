package com.margelo.nitro.flyck_notifications

import com.margelo.nitro.flyck.*

import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.util.Base64
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.Person
import androidx.core.content.LocusIdCompat
import androidx.core.content.pm.ShortcutInfoCompat
import androidx.core.content.pm.ShortcutManagerCompat
import androidx.core.graphics.drawable.IconCompat
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.concurrent.Executors
import org.json.JSONArray
import org.json.JSONObject

private const val TAG = "FlyckNotifications"

/**
 * Conversation notifications: a `MessagingStyle` with a `Person` for each sender, backed by a
 * long-lived dynamic shortcut, so Android and One UI list them under Conversations. A new message
 * for a conversation adds to the messages its notification shows; replies show as the user's.
 *
 * Posting reads avatars from files or the network, so it runs on one background thread, which also
 * keeps two quick messages in order.
 */
internal object ConversationNotifications {
  private const val PREFERENCES = "flyck.conversations"
  private const val AVATAR_PIXELS = 192
  private const val DOWNLOAD_TIMEOUT_MS = 8000

  private val worker = Executors.newSingleThreadExecutor { runnable -> Thread(runnable, "flyck-conversations") }

  /** The last request posted for each conversation notification, kept to post it again after a reply. */
  private fun preferences(context: Context) =
    context.applicationContext.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE)

  fun isConversation(context: Context, notificationId: String) = preferences(context).contains(notificationId)

  fun conversationJson(conversation: NativeConversation, context: Context): JSONObject {
    fun person(person: NativeConversationPerson) =
      JSONObject().put("id", person.id).put("name", person.name).apply {
        person.avatar?.let { put("avatar", storedImage(context, it)) }
      }
    val messages = JSONArray()
    for (message in conversation.messages) {
      val entry = JSONObject().put("text", message.text).put("at", message.at)
      message.sender?.let { entry.put("sender", person(it)) }
      messages.put(entry)
    }
    return JSONObject().put("id", conversation.id).put("isGroup", conversation.isGroup).put("messages", messages).apply {
      conversation.title?.let { put("title", it) }
      conversation.avatar?.let { put("avatar", storedImage(context, it)) }
      conversation.me?.let { put("me", person(it)) }
    }
  }

  /** A `data:` URL written to a cache file, so stored requests stay small; other images unchanged. */
  private fun storedImage(context: Context, image: String): String {
    if (!image.startsWith("data:")) return image
    return try {
      val file = File(avatarDirectory(context), "${hash(image)}.png")
      if (!file.exists()) file.writeBytes(Base64.decode(image.substringAfter(","), Base64.DEFAULT))
      file.absolutePath
    } catch (error: Exception) {
      Log.w(TAG, "Could not store a notification image.", error)
      image
    }
  }

  /**
   * Posts [request] as a conversation on the background thread. `builder` already has the channel,
   * text, tap and actions; this adds the style, shortcut and category. With [silent], as after a
   * reply, it updates without sound or a heads-up.
   */
  fun post(context: Context, id: String, request: JSONObject, builder: NotificationCompat.Builder, silent: Boolean) {
    val app = context.applicationContext
    worker.execute {
      try {
        val notification = build(app, id, request, builder, silent)
        // Kept without the messages, which the shown notification holds.
        val stored = JSONObject(request.toString())
        stored.getJSONObject("conversation").put("messages", JSONArray())
        preferences(app).edit().putString(id, stored.toString()).apply()
        NotificationManagerCompat.from(app).notify(id, 0, notification)
      } catch (error: SecurityException) {
        Log.w(TAG, "Could not post a conversation notification.", error)
      } catch (error: Exception) {
        Log.e(TAG, "Could not post a conversation notification.", error)
      }
    }
  }

  private fun build(
    context: Context,
    id: String,
    request: JSONObject,
    builder: NotificationCompat.Builder,
    silent: Boolean,
  ): android.app.Notification {
    val conversation = request.getJSONObject("conversation")
    val conversationId = conversation.getString("id")
    val isGroup = conversation.optBoolean("isGroup")
    val title = conversation.optString("title").ifEmpty { null }
    val icons = mutableMapOf<String, IconCompat?>()
    fun iconOf(image: String?): IconCompat? = image?.let { icons.getOrPut(it) { loadIcon(context, it) } }
    val meJson = conversation.optJSONObject("me")
    val me =
      Person.Builder()
        .setKey("me")
        .setName(meJson?.optString("name")?.ifEmpty { null } ?: "You")
        .setIcon(iconOf(meJson?.optString("avatar")?.ifEmpty { null }))
        .build()
    val style = NotificationCompat.MessagingStyle(me)
    if (isGroup) style.setConversationTitle(title)
    style.setGroupConversation(isGroup)

    // The messages the conversation shows already: the history lives in the shown notification,
    // so a notification the user dismissed starts the conversation over.
    shown(context, id)?.let { previous ->
      NotificationCompat.MessagingStyle.extractMessagingStyleFromNotification(previous)?.messages?.forEach {
        style.addMessage(it)
      }
    }
    val people = linkedMapOf<String, Person>()
    val messages = conversation.getJSONArray("messages")
    for (index in 0 until messages.length()) {
      val message = messages.getJSONObject(index)
      val sender =
        message.optJSONObject("sender")?.let { json ->
          people.getOrPut(json.getString("id")) {
            Person.Builder()
              .setKey(json.getString("id"))
              .setName(json.getString("name"))
              .setIcon(iconOf(json.optString("avatar").ifEmpty { null }))
              .build()
          }
        }
      style.addMessage(NotificationCompat.MessagingStyle.Message(message.getString("text"), message.optLong("at", System.currentTimeMillis()), sender))
    }

    // Only messages from others refresh the shortcut: a reply alone would drop its picture.
    if (people.isNotEmpty()) {
      val shortcutIcon = iconOf(conversation.optString("avatar").ifEmpty { null }) ?: people.values.last().icon
      val label = title ?: people.values.last().name?.toString() ?: request.getString("title")
      pushShortcut(context, conversationId, label, shortcutIcon, people.values.toList(), request)
    }

    builder
      .setStyle(style)
      .setCategory(NotificationCompat.CATEGORY_MESSAGE)
      .setShortcutId(conversationId)
      .setLocusId(LocusIdCompat(conversationId))
      .setSilent(silent)
    // A direct chat's picture beside it on Android versions before conversations.
    if (!isGroup) people.values.lastOrNull()?.icon?.let { icon -> bitmapOf(context, icon)?.let { builder.setLargeIcon(it) } }
    return builder.build()
  }

  private fun shown(context: Context, id: String): android.app.Notification? =
    context.getSystemService(NotificationManager::class.java).activeNotifications
      .firstOrNull { it.tag == id && it.id == 0 }
      ?.notification

  /**
   * The long-lived shortcut that makes the notification a conversation; without one Android
   * shows it as an ordinary notification. Opening it opens the notification's URL.
   */
  private fun pushShortcut(
    context: Context,
    conversationId: String,
    label: String,
    icon: IconCompat?,
    people: List<Person>,
    request: JSONObject,
  ) {
    val launch = context.packageManager.getLaunchIntentForPackage(context.packageName) ?: return
    val intent =
      Intent(LocalNotifications.OPEN_ACTION)
        .setComponent(launch.component)
        .setData(Uri.parse("flyck-conversation:$conversationId"))
        .putExtra(LocalNotifications.ID_EXTRA, conversationId)
        .putExtra(FlyckActivity.TOKEN_EXTRA, InstallToken.value(context))
    request.optString("url").ifEmpty { null }?.let { intent.putExtra(LocalNotifications.URL_EXTRA, it) }
    val shortcut =
      ShortcutInfoCompat.Builder(context, conversationId)
        .setShortLabel(label)
        .setLongLived(true)
        .setLocusId(LocusIdCompat(conversationId))
        .setPersons(people.toTypedArray())
        .setIntent(intent)
        .apply { if (icon != null) setIcon(icon) }
        .build()
    try {
      ShortcutManagerCompat.pushDynamicShortcut(context, shortcut)
    } catch (error: Exception) {
      // Rate limits and launchers without shortcuts: the notification still posts.
      Log.w(TAG, "Could not publish the conversation shortcut.", error)
    }
  }

  /** Posts the conversation again after the app handled a reply on it; see `finishReply`. */
  fun finishReply(context: Context, notificationId: String, text: String?) {
    val app = context.applicationContext
    val stored = preferences(app).getString(notificationId, null)
    if (stored == null) {
      NotificationManagerCompat.from(app).cancel(notificationId, 0)
      return
    }
    val request = JSONObject(stored)
    val messages = JSONArray()
    if (text != null) messages.put(JSONObject().put("text", text).put("at", System.currentTimeMillis()))
    request.getJSONObject("conversation").put("messages", messages)
    LocalNotifications.repost(app, notificationId, request)
  }

  /** Removes conversation `conversationId`'s notifications and reports its shortcut used. */
  fun clear(context: Context, conversationId: String) {
    val app = context.applicationContext
    worker.execute {
      val preferences = preferences(app)
      val manager = NotificationManagerCompat.from(app)
      val editor = preferences.edit()
      for ((id, value) in preferences.all) {
        val conversation = (value as? String)?.let { runCatching { JSONObject(it).getJSONObject("conversation") }.getOrNull() }
        if (conversation?.optString("id") == conversationId) {
          manager.cancel(id, 0)
          editor.remove(id)
        }
      }
      editor.apply()
      for (active in app.getSystemService(NotificationManager::class.java).activeNotifications) {
        if (active.notification.shortcutId == conversationId) manager.cancel(active.tag, active.id)
      }
      try {
        ShortcutManagerCompat.reportShortcutUsed(app, conversationId)
      } catch (_: Exception) {}
    }
  }

  /** Forgets notification `id`, which was cancelled. */
  fun forget(context: Context, id: String) {
    preferences(context).edit().remove(id).apply()
  }

  private fun avatarDirectory(context: Context) = File(context.cacheDir, "flyck-notification-images").apply { mkdirs() }

  private fun hash(text: String): String =
    MessageDigest.getInstance("SHA-256").digest(text.toByteArray()).joinToString("") { "%02x".format(it) }.take(32)

  /** Reads an avatar on this background thread; null shows the system's placeholder. */
  private fun loadIcon(context: Context, image: String): IconCompat? =
    try {
      readBitmap(context, image)?.let { IconCompat.createWithBitmap(scaled(it)) }
    } catch (error: Exception) {
      Log.w(TAG, "Could not read the notification image $image.", error)
      null
    }

  private fun readBitmap(context: Context, image: String): Bitmap? =
    when {
      image.startsWith("data:") -> Base64.decode(image.substringAfter(","), Base64.DEFAULT).let { BitmapFactory.decodeByteArray(it, 0, it.size) }
      image.startsWith("http://") || image.startsWith("https://") -> BitmapFactory.decodeFile(download(context, image).absolutePath)
      image.startsWith("file://") -> BitmapFactory.decodeFile(Uri.parse(image).path)
      image.startsWith("/") -> BitmapFactory.decodeFile(image)
      else -> {
        // A bundled image, which Nitro UI writes as a drawable named after it.
        val id = context.resources.getIdentifier(image, "drawable", context.packageName)
        if (id == 0) null else BitmapFactory.decodeResource(context.resources, id)
      }
    }

  /** Downloads `url` once into the cache; later notifications read the file. */
  private fun download(context: Context, url: String): File {
    val file = File(avatarDirectory(context), hash(url))
    if (file.exists()) return file
    val connection = URL(url).openConnection() as HttpURLConnection
    connection.connectTimeout = DOWNLOAD_TIMEOUT_MS
    connection.readTimeout = DOWNLOAD_TIMEOUT_MS
    try {
      if (connection.responseCode !in 200..299) throw java.io.IOException("HTTP ${connection.responseCode}")
      val partial = File(file.path + ".part")
      connection.inputStream.use { input -> partial.outputStream().use { input.copyTo(it) } }
      partial.renameTo(file)
    } finally {
      connection.disconnect()
    }
    return file
  }

  private fun scaled(bitmap: Bitmap): Bitmap {
    val side = maxOf(bitmap.width, bitmap.height)
    if (side <= AVATAR_PIXELS) return bitmap
    val scale = AVATAR_PIXELS.toFloat() / side
    return Bitmap.createScaledBitmap(bitmap, (bitmap.width * scale).toInt(), (bitmap.height * scale).toInt(), true)
  }

  private fun bitmapOf(context: Context, icon: IconCompat): Bitmap? =
    runCatching {
      val drawable = icon.loadDrawable(context) ?: return null
      (drawable as? android.graphics.drawable.BitmapDrawable)?.bitmap
    }.getOrNull()
}

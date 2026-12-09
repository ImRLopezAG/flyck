package com.margelo.nitro.flyck_share

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.OpenableColumns
import android.util.Log
import android.webkit.MimeTypeMap
import com.margelo.nitro.flyck.FlyckActivity
import com.margelo.nitro.flyck.FlyckActivityListener
import java.io.File
import java.util.UUID
import java.util.concurrent.Executors

/**
 * Shares other apps send to this one. The listener copies each one into the app's cache and keeps
 * it here until JavaScript takes it; a listener set from JavaScript is told at once.
 */
internal object IncomingShares {
  private val main = Handler(Looper.getMainLooper())
  private var pending: IncomingShare? = null
  /** Told of each share as it arrives; one that came before JavaScript listened waits in `take`. */
  var listener: ((IncomingShare) -> Unit)? = null

  fun take(): IncomingShare? = synchronized(this) { pending.also { pending = null } }

  fun deliver(share: IncomingShare) {
    main.post {
      synchronized(this) { pending = share }
      listener?.invoke(share)
    }
  }
}

/**
 * Takes `ACTION_SEND` and `ACTION_SEND_MULTIPLE` intents before the router: the text, the subject,
 * and each stream copied into the app's cache, since the sender's read grant ends with the intent.
 * `flyck setup` adds the intent filters from the `receive` option of `@flyck/share/plugin`.
 */
class ShareInActivityListener : FlyckActivityListener {
  private val copier = Executors.newSingleThreadExecutor()

  override fun onIntent(activity: FlyckActivity, intent: Intent): Boolean {
    if (intent.action != Intent.ACTION_SEND && intent.action != Intent.ACTION_SEND_MULTIPLE) return false
    val text = intent.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString()
    val subject = intent.getStringExtra(Intent.EXTRA_SUBJECT) ?: intent.getStringExtra(Intent.EXTRA_TITLE)
    val streams = streamsOf(intent)
    val context = activity.applicationContext
    copier.execute {
      val folder = File(context.cacheDir, "flyck-share-in/${UUID.randomUUID()}").apply { mkdirs() }
      val files = mutableListOf<String>()
      val types = mutableListOf<String>()
      for ((index, uri) in streams.withIndex()) {
        try {
          val type = context.contentResolver.getType(uri) ?: "application/octet-stream"
          val target = File(folder, fileName(context, uri, type, index))
          context.contentResolver.openInputStream(uri)?.use { input ->
            target.outputStream().use { output -> input.copyTo(output) }
          } ?: continue
          files.add(target.absolutePath)
          types.add(type)
        } catch (error: Exception) {
          Log.w("FlyckShare", "Could not read a shared file: $uri", error)
        }
      }
      if (text == null && files.isEmpty()) return@execute
      IncomingShares.deliver(
        IncomingShare(
          id = folder.name,
          text = text,
          subject = subject,
          files = files.toTypedArray(),
          mimeTypes = types.toTypedArray(),
        ),
      )
    }
    return true
  }

  private fun streamsOf(intent: Intent): List<Uri> {
    if (intent.action == Intent.ACTION_SEND) {
      val uri =
        if (Build.VERSION.SDK_INT >= 33) intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
        else @Suppress("DEPRECATION") intent.getParcelableExtra<Uri>(Intent.EXTRA_STREAM)
      return listOfNotNull(uri)
    }
    val uris =
      if (Build.VERSION.SDK_INT >= 33) intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM, Uri::class.java)
      else @Suppress("DEPRECATION") intent.getParcelableArrayListExtra<Uri>(Intent.EXTRA_STREAM)
    return uris.orEmpty()
  }

  /** The sender's display name, without folders, or a name made from the type. */
  private fun fileName(context: Context, uri: Uri, type: String, index: Int): String {
    val named =
      runCatching {
          context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { cursor ->
            if (cursor.moveToFirst()) cursor.getString(0) else null
          }
        }
        .getOrNull()
    val clean = named?.substringAfterLast('/')?.takeIf { it.isNotBlank() && it != "." && it != ".." }
    if (clean != null) return clean
    val extension = MimeTypeMap.getSingleton().getExtensionFromMimeType(type) ?: "bin"
    return "shared-$index.$extension"
  }
}

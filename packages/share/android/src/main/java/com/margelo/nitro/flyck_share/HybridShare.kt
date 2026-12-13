package com.margelo.nitro.flyck_share

import android.app.Activity
import android.app.Application
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.ClipData
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.Promise
import com.margelo.nitro.core.callSync
import com.margelo.nitro.renderer.AndroidHost
import java.io.File
import java.util.UUID
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlin.coroutines.resume

/**
 * The provider that hands shared files to other apps as content URIs. `flyck setup` declares
 * it in the app's manifest with `flyck_share_paths`, which limits it to the app's files and
 * cache folders.
 */
class FlyckShareProvider : FileProvider()

/** How long after the host activity resumes a pick can still arrive before the sheet counts as dismissed. */
private const val DISMISS_DELAY_MS = 600L

/**
 * An absolute path or `file://` URL as given. A relative path is inside the app's files folder, as
 * for transfers, and is refused when it resolves outside it, including through a symbolic link.
 */
internal fun sharedFile(context: Context, file: String): File {
  if (file.startsWith("file://")) return File(Uri.parse(file).path.orEmpty())
  if (file.startsWith("/")) return File(file)
  val base = context.filesDir.canonicalFile
  val target = File(base, file).canonicalFile
  require(target.path.startsWith(base.path + File.separator)) { "The file $file is outside the app's files folder." }
  return target
}

/**
 * The narrowest MIME type that covers every file: the type itself, `image/*` for a PNG and a
 * JPEG, or `*/*` across kinds, so targets that take only that kind are still offered.
 */
internal fun commonMimeType(types: List<String>): String {
  val distinct = types.distinct()
  distinct.singleOrNull()?.let { return it }
  val tops = distinct.map { it.substringBefore('/') }.distinct()
  val top = tops.singleOrNull()
  return if (top == null || top == "*") "*/*" else "$top/*"
}

class HybridShare : HybridShareSpec() {
  override fun share(request: NativeShareRequest): Promise<NativeShareResult> = Promise.async { present(request) }

  override fun takeIncoming(): IncomingShare? = IncomingShares.take()

  override fun setIncomingListener(listener: Callback<(share: IncomingShare) -> Unit>?) {
    val receive: ((IncomingShare) -> Unit)? = if (listener == null) null else { share -> listener.callSync(share) }
    IncomingShares.listener = receive
    if (receive == null) return
    // A share arriving after this runtime closes waits in `take` for the next one.
    com.margelo.nitro.flyck.RuntimeListeners.add { if (IncomingShares.listener === receive) IncomingShares.listener = null }
  }

  private fun contentUri(context: Context, file: String): Uri {
    val target = sharedFile(context, file)
    require(target.isFile) { "The file $file does not exist." }
    return FileProvider.getUriForFile(context, "${context.packageName}.flyck.share", target)
  }

  private fun sendIntent(context: Context, request: NativeShareRequest): Intent {
    val text = listOfNotNull(request.message?.takeIf { it.isNotEmpty() }, request.url).joinToString("\n")
    val uris = request.files.map { contentUri(context, it) }
    require(text.isNotEmpty() || uris.isNotEmpty()) { "Nothing to share: pass a message, a URL or files." }
    val intent = Intent(if (uris.size > 1) Intent.ACTION_SEND_MULTIPLE else Intent.ACTION_SEND)
    val types = uris.map { context.contentResolver.getType(it) ?: "*/*" }
    intent.type = if (uris.isEmpty()) "text/plain" else commonMimeType(types)
    if (uris.size == 1) intent.putExtra(Intent.EXTRA_STREAM, uris[0])
    if (uris.size > 1) intent.putParcelableArrayListExtra(Intent.EXTRA_STREAM, ArrayList(uris))
    if (text.isNotEmpty()) intent.putExtra(Intent.EXTRA_TEXT, text)
    request.title?.let {
      intent.putExtra(Intent.EXTRA_SUBJECT, it)
      // Android 10+ ignores the chooser's own title for ACTION_SEND; its preview shows this one.
      intent.putExtra(Intent.EXTRA_TITLE, it)
    }
    if (uris.isNotEmpty()) {
      // A grant through the clip reaches every URI, and the chooser passes it on to the target.
      intent.clipData = ClipData.newRawUri(null, uris[0]).also { clip -> uris.drop(1).forEach { clip.addItem(ClipData.Item(it)) } }
      intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    }
    return intent
  }

  /**
   * Opens the chooser and resolves when the user picks a target (`completed`, with its package) or
   * comes back without one. Android reports only the pick; a dismissal is the host activity
   * resuming with no pick after a short wait, since the pick's broadcast can trail the resume.
   */
  private suspend fun present(request: NativeShareRequest): NativeShareResult =
    withContext(Dispatchers.Main) {
      val activity = AndroidHost.activity
      val send = sendIntent(activity, request)
      suspendCancellableCoroutine { continuation ->
        val action = "com.margelo.nitro.flyck_share.SHARE_CHOSEN.${UUID.randomUUID()}"
        val handler = Handler(Looper.getMainLooper())
        var finished = false
        var paused = false
        lateinit var receiver: BroadcastReceiver
        lateinit var callbacks: Application.ActivityLifecycleCallbacks

        fun finish(result: NativeShareResult) {
          if (finished) return
          finished = true
          handler.removeCallbacksAndMessages(null)
          runCatching { activity.unregisterReceiver(receiver) }
          activity.application.unregisterActivityLifecycleCallbacks(callbacks)
          if (continuation.isActive) continuation.resume(result)
        }

        receiver =
          object : BroadcastReceiver() {
            override fun onReceive(context: Context, intent: Intent) {
              val chosen =
                if (Build.VERSION.SDK_INT >= 33) {
                  intent.getParcelableExtra(Intent.EXTRA_CHOSEN_COMPONENT, ComponentName::class.java)
                } else {
                  @Suppress("DEPRECATION") intent.getParcelableExtra<ComponentName>(Intent.EXTRA_CHOSEN_COMPONENT)
                }
              finish(NativeShareResult(completed = true, activity = chosen?.packageName))
            }
          }
        callbacks =
          object : Application.ActivityLifecycleCallbacks {
            override fun onActivityPaused(a: Activity) {
              if (a === activity) paused = true
            }
            override fun onActivityResumed(a: Activity) {
              if (a === activity && paused) {
                handler.postDelayed({ finish(NativeShareResult(completed = false, activity = null)) }, DISMISS_DELAY_MS)
              }
            }
            override fun onActivityCreated(a: Activity, state: Bundle?) {}
            override fun onActivityStarted(a: Activity) {}
            override fun onActivityStopped(a: Activity) {}
            override fun onActivitySaveInstanceState(a: Activity, state: Bundle) {}
            // A recreated activity (rotation, process config change) never resumes this one, and the
            // receiver dies with it: settle as dismissed rather than leaving the promise pending.
            override fun onActivityDestroyed(a: Activity) {
              if (a === activity) finish(NativeShareResult(completed = false, activity = null))
            }
          }
        ContextCompat.registerReceiver(activity, receiver, IntentFilter(action), ContextCompat.RECEIVER_NOT_EXPORTED)
        activity.application.registerActivityLifecycleCallbacks(callbacks)
        continuation.invokeOnCancellation { finish(NativeShareResult(completed = false, activity = null)) }
        // Mutable, so the system can add the chosen component; explicit through the package, as Android 14 requires.
        val picked =
          PendingIntent.getBroadcast(
            activity,
            0,
            Intent(action).setPackage(activity.packageName),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_MUTABLE,
          )
        activity.startActivity(Intent.createChooser(send, request.title, picked.intentSender))
      }
    }

  companion object : HybridShareSpec.Companion {
    override fun constructor() = HybridShare()
  }
}

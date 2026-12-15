package com.margelo.nitro.flyck_camera

import android.Manifest
import android.app.Activity
import android.content.pm.PackageManager
import android.net.Uri
import androidx.activity.result.ActivityResultLauncher
import androidx.activity.result.IntentSenderRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleOwner
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.documentscanner.GmsDocumentScannerOptions
import com.google.mlkit.vision.documentscanner.GmsDocumentScanning
import com.google.mlkit.vision.documentscanner.GmsDocumentScanningResult
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import com.margelo.nitro.renderer.AndroidHost
import java.io.File
import java.io.IOException
import java.util.UUID
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext

internal suspend fun readText(path: String): String = withContext(Dispatchers.IO) {
  val image = InputImage.fromFilePath(AndroidHost.context, Uri.fromFile(File(path)))
  val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
  try {
    Tasks.await(recognizer.process(image)).text
  } finally {
    recognizer.close()
  }
}

private val scanning = AtomicBoolean(false)

internal suspend fun captureDocument(): Array<String> {
  check(scanning.compareAndSet(false, true)) { "busy: a document scan is already open." }
  try {
    val pages = withContext(Dispatchers.Main) { launchScanner() }
    if (pages.isEmpty()) return emptyArray()
    return withContext(Dispatchers.IO) {
      val context = AndroidHost.context
      val folder = File(context.cacheDir, "flyck-document-${UUID.randomUUID()}")
      check(folder.mkdirs()) { "camera: could not create document directory." }
      try {
        pages.mapIndexed { index, uri ->
          val file = File(folder, "$index.jpg")
          val input = context.contentResolver.openInputStream(uri) ?: throw IOException("Missing page.")
          input.use { source -> file.outputStream().use { source.copyTo(it) } }
          check(file.length() > 0) { "camera: empty document page." }
          file.absolutePath
        }.toTypedArray()
      } catch (error: Exception) {
        folder.deleteRecursively()
        throw error
      }
    }
  } finally {
    scanning.set(false)
  }
}

private suspend fun launchScanner(): List<Uri> {
  val activity = runCatching { AndroidHost.activity }.getOrNull()
  check(activity != null && activity.lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED) &&
    hasCamera(CameraFacing.BACK)) { "unavailable: scanning needs a foreground screen and a back camera." }
  check(activity.checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
    "permission: grant camera access before scanning."
  }
  var launcher: ActivityResultLauncher<IntentSenderRequest>? = null
  var observer: DefaultLifecycleObserver? = null
  try {
    return suspendCancellableCoroutine { pending ->
      val destroyed = object : DefaultLifecycleObserver {
        override fun onDestroy(owner: LifecycleOwner) {
          if (pending.isActive) pending.resume(emptyList())
        }
      }
      observer = destroyed
      activity.lifecycle.addObserver(destroyed)
      try {
        val options = GmsDocumentScannerOptions.Builder()
          .setGalleryImportAllowed(false)
          .setResultFormats(GmsDocumentScannerOptions.RESULT_FORMAT_JPEG)
          .build()
        GmsDocumentScanning.getClient(options).getStartScanIntent(activity).addOnCompleteListener { task ->
          if (!pending.isActive) return@addOnCompleteListener
          try {
            check(task.isSuccessful && activity.lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) {
              "unavailable: document scanner or foreground screen unavailable."
            }
            val registered = activity.activityResultRegistry.register(
              "flyck-document-${UUID.randomUUID()}", ActivityResultContracts.StartIntentSenderForResult(),
            ) { result ->
              if (!pending.isActive) return@register
              pending.resumeWith(runCatching {
                when {
                  result.data?.hasExtra(ActivityResultContracts.StartIntentSenderForResult.EXTRA_SEND_INTENT_EXCEPTION) == true ->
                    error("unavailable: could not launch the scanner.")
                  result.resultCode == Activity.RESULT_CANCELED -> emptyList()
                  result.resultCode == Activity.RESULT_OK -> {
                    val pages = GmsDocumentScanningResult.fromActivityResultIntent(requireNotNull(result.data))?.pages
                    check(!pages.isNullOrEmpty()) { "camera: missing document pages." }
                    pages.map { it.imageUri }
                  }
                  else -> error("camera: document scan failed.")
                }
              })
            }
            launcher = registered
            registered.launch(IntentSenderRequest.Builder(task.result).build())
          } catch (error: Exception) {
            if (pending.isActive) pending.resumeWithException(IllegalStateException("unavailable: cannot open scanner.", error))
          }
        }
      } catch (error: Exception) {
        pending.resumeWithException(IllegalStateException("unavailable: scanner unavailable.", error))
      }
    }
  } finally {
    observer?.let { activity.lifecycle.removeObserver(it) }
    launcher?.unregister()
  }
}

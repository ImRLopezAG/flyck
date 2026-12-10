package com.margelo.nitro.imagepicker

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import androidx.exifinterface.media.ExifInterface
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Build
import android.provider.MediaStore
import android.webkit.MimeTypeMap
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import com.margelo.nitro.core.Promise
import com.margelo.nitro.renderer.AndroidHost
import java.io.File
import java.util.UUID
import java.util.concurrent.atomic.AtomicReference
import kotlin.coroutines.resume
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext

/**
 * The Android Photo Picker (`PickVisualMedia`), which runs in the system and needs no media
 * permission. On devices without it, the contracts fall back to the system document picker.
 */
class HybridImagePicker : HybridImagePickerSpec() {
  /** Whether a picker is open now; a second would leave the first one's promise unsettled. */
  private val picking = java.util.concurrent.atomic.AtomicBoolean(false)

  override fun pick(options: NativePickOptions): Promise<Array<PickedMedia>> =
    Promise.async {
      check(picking.compareAndSet(false, true)) { "The picker is already open." }
      val uris = try { launch(options) } finally { picking.set(false) }
      withContext(Dispatchers.IO) { uris.map { load(AndroidHost.context, it, options.quality) }.toTypedArray() }
    }

  private fun mediaType(media: PickerMedia): ActivityResultContracts.PickVisualMedia.VisualMediaType =
    when (media) {
      PickerMedia.IMAGES -> ActivityResultContracts.PickVisualMedia.ImageOnly
      PickerMedia.VIDEOS -> ActivityResultContracts.PickVisualMedia.VideoOnly
      PickerMedia.ALL -> ActivityResultContracts.PickVisualMedia.ImageAndVideo
    }

  /** The picker's own cap on items; asking for more makes the multiple-pick contract throw. */
  private fun cap(limit: Int): Int =
    if (Build.VERSION.SDK_INT >= 33) minOf(limit, MediaStore.getPickImagesMaxLimit()) else limit

  /** Opens the picker and resolves to the chosen URIs, or to none when the user backs out. */
  private suspend fun launch(options: NativePickOptions): List<Uri> =
    withContext(Dispatchers.Main) {
      val activity = AndroidHost.activity
      val registry = activity.activityResultRegistry
      val key = "flyck-image-picker-${UUID.randomUUID()}"
      val request = PickVisualMediaRequest(mediaType(options.media))
      val limit = cap(options.limit.toInt().coerceAtLeast(1))
      val launcherRef = AtomicReference<androidx.activity.result.ActivityResultLauncher<PickVisualMediaRequest>>()
      suspendCancellableCoroutine { continuation ->
        // The result of a picker opened by an activity that is then recreated goes to the new one,
        // whose registry does not know this key: settle as a cancel instead of hanging, which also
        // lets `picking` reset.
        val destroyed =
          object : androidx.lifecycle.DefaultLifecycleObserver {
            override fun onDestroy(owner: androidx.lifecycle.LifecycleOwner) {
              launcherRef.get()?.unregister()
              if (continuation.isActive) continuation.resume(emptyList())
            }
          }
        activity.lifecycle.addObserver(destroyed)
        // One cancellation handler: a continuation takes only one, and a second throws.
        continuation.invokeOnCancellation {
          activity.lifecycle.removeObserver(destroyed)
          launcherRef.get()?.unregister()
        }
        if (limit <= 1) {
          val launcher =
            registry.register(key, ActivityResultContracts.PickVisualMedia()) { uri ->
              launcherRef.get()?.unregister()
              activity.lifecycle.removeObserver(destroyed)
              if (continuation.isActive) continuation.resume(listOfNotNull(uri))
            }
          launcherRef.set(launcher)
          launcher.launch(request)
        } else {
          val launcher =
            registry.register(key, ActivityResultContracts.PickMultipleVisualMedia(limit)) { uris ->
              launcherRef.get()?.unregister()
              activity.lifecycle.removeObserver(destroyed)
              // The document-picker fallback ignores the maximum, so the list is cut here.
              if (continuation.isActive) continuation.resume(uris.take(limit))
            }
          launcherRef.set(launcher)
          launcher.launch(request)
        }
      }
    }

  /** Copies the item into the cache, where JavaScript and other native code can read it by path. */
  private fun load(context: Context, uri: Uri, quality: Double): PickedMedia {
    val resolver = context.contentResolver
    val mime = resolver.getType(uri) ?: "application/octet-stream"
    val isVideo = mime.startsWith("video/")
    val folder = File(context.cacheDir, "flyck-picker").apply { mkdirs() }
    val extension = MimeTypeMap.getSingleton().getExtensionFromMimeType(mime) ?: "dat"
    var file = File(folder, "${UUID.randomUUID()}.$extension")
    resolver.openInputStream(uri).use { input ->
      checkNotNull(input) { "The picked item could not be read." }
      file.outputStream().use { input.copyTo(it) }
    }
    var width = 0
    var height = 0
    var outMime = mime
    if (isVideo) {
      val retriever = MediaMetadataRetriever()
      runCatching {
        retriever.setDataSource(file.path)
        val rotation = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION)?.toIntOrNull() ?: 0
        val w = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)?.toIntOrNull() ?: 0
        val h = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)?.toIntOrNull() ?: 0
        if (rotation == 90 || rotation == 270) { width = h; height = w } else { width = w; height = h }
      }
      retriever.release()
    } else {
      if (quality < 1) {
        // Decoding a camera photo at full size can exhaust the heap: read its size first and
        // subsample by a power of two so the longer side stays within MAX_DECODED_SIDE.
        val size = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(file.path, size)
        var sample = 1
        while (maxOf(size.outWidth, size.outHeight) / sample > MAX_DECODED_SIDE) sample *= 2
        val decoded = BitmapFactory.decodeFile(file.path, BitmapFactory.Options().apply { inSampleSize = sample })
        if (decoded != null) {
          // Decoding drops the EXIF orientation and the JPEG written below carries none, so the pixels are turned.
          val bitmap = rotated(decoded, orientationOf(file))
          val jpeg = File(folder, "${UUID.randomUUID()}.jpg")
          jpeg.outputStream().use { bitmap.compress(Bitmap.CompressFormat.JPEG, (quality.coerceIn(0.0, 1.0) * 100).toInt(), it) }
          if (bitmap !== decoded) decoded.recycle()
          bitmap.recycle()
          file.delete()
          file = jpeg
          outMime = "image/jpeg"
        }
      }
      val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
      BitmapFactory.decodeFile(file.path, bounds)
      width = maxOf(bounds.outWidth, 0)
      height = maxOf(bounds.outHeight, 0)
      // A re-encoded file is already upright; an original with orientation 5 to 8 lies on its side.
      if (outMime == mime && orientationOf(file) in 5..8) { val t = width; width = height; height = t }
    }
    return PickedMedia(
      uri = Uri.fromFile(file).toString(),
      type = if (isVideo) PickedMediaType.VIDEO else PickedMediaType.IMAGE,
      width = width.toDouble(),
      height = height.toDouble(),
      mimeType = outMime,
      fileName = file.name,
    )
  }

  private fun orientationOf(file: File): Int =
    runCatching { ExifInterface(file.path).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL) }
      .getOrDefault(ExifInterface.ORIENTATION_NORMAL)

  private fun rotated(bitmap: Bitmap, orientation: Int): Bitmap {
    val matrix = Matrix()
    when (orientation) {
      ExifInterface.ORIENTATION_ROTATE_90 -> matrix.postRotate(90f)
      ExifInterface.ORIENTATION_ROTATE_180 -> matrix.postRotate(180f)
      ExifInterface.ORIENTATION_ROTATE_270 -> matrix.postRotate(270f)
      ExifInterface.ORIENTATION_FLIP_HORIZONTAL -> matrix.postScale(-1f, 1f)
      ExifInterface.ORIENTATION_FLIP_VERTICAL -> matrix.postScale(1f, -1f)
      ExifInterface.ORIENTATION_TRANSPOSE -> { matrix.postRotate(90f); matrix.postScale(-1f, 1f) }
      ExifInterface.ORIENTATION_TRANSVERSE -> { matrix.postRotate(270f); matrix.postScale(-1f, 1f) }
      else -> return bitmap
    }
    return Bitmap.createBitmap(bitmap, 0, 0, bitmap.width, bitmap.height, matrix, true)
  }

  companion object : HybridImagePickerSpec.Companion {
    /** The longest side a re-encoded (quality < 1) image is decoded at. */
    private const val MAX_DECODED_SIDE = 4096

    override fun constructor() = HybridImagePicker()
  }
}

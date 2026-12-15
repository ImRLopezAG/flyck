package com.margelo.nitro.flyck_image

import android.graphics.BitmapFactory
import androidx.exifinterface.media.ExifInterface
import com.margelo.nitro.core.ArrayBuffer
import com.margelo.nitro.core.Promise
import com.margelo.nitro.renderer.AndroidHost
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.UUID
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/** Downloads image URLs into the app's cache directory with `HttpURLConnection`, and reads them back. */
class HybridImageCache : HybridImageCacheSpec() {
  override fun cacheBudgetMiB(): Double {
    val manager = AndroidHost.context.getSystemService(android.app.ActivityManager::class.java)
    val heap = Runtime.getRuntime().maxMemory() / (1024.0 * 1024.0)
    return if (manager?.isLowRamDevice == true) minOf(16.0, heap / 6) else heap / 6
  }

  /** Cached images live in the app's cache directory, which the system may empty when space runs low. */
  private val folder: File
    get() = File(AndroidHost.context.cacheDir, "flyck-image")

  /**
   * Downloads for the memory and none policies, which outlive no launch: the folder is emptied the
   * first time it is used in a launch, and `clear()` removes it with the rest.
   */
  private val temporaryFolder: File by lazy { File(folder, "tmp").also { it.deleteRecursively() } }

  /** The cached file for a key: the SHA-256 of the key, so any URL or custom key maps to a safe name. */
  private fun cachedFile(key: String): File {
    val digest = MessageDigest.getInstance("SHA-256").digest(key.toByteArray(Charsets.UTF_8))
    return File(folder, digest.joinToString("") { "%02x".format(it) })
  }

  /** The pixel size from an image file's header, without decoding it; 0 by 0 when unreadable. */
  private fun describe(file: File): CachedImageFile {
    val options = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeFile(file.path, options)
    var width = options.outWidth.coerceAtLeast(0).toDouble()
    var height = options.outHeight.coerceAtLeast(0).toDouble()
    // EXIF orientations that rotate by 90 degrees swap the displayed sides.
    val rotated =
      runCatching { ExifInterface(file.path).rotationDegrees % 180 != 0 }.getOrDefault(false)
    if (rotated) width = height.also { height = width }
    return CachedImageFile(path = file.path, width = width, height = height)
  }

  override fun fetch(url: String, headers: Map<String, String>, key: String, persist: Boolean): Promise<CachedImageFile> {
    val remote = URL(url)
    if (remote.protocol != "http" && remote.protocol != "https") throw IOException("$url is not an http(s) URL.")
    return Promise.async {
      withContext(Dispatchers.IO) {
        // First use of temporaryFolder removes files from the previous launch.
        val destination = if (persist) cachedFile(key) else File(temporaryFolder, UUID.randomUUID().toString())
        if (persist && destination.exists()) return@withContext describe(destination)
        destination.parentFile?.mkdirs()
        val partial = File(destination.parentFile, ".${destination.name}.${UUID.randomUUID()}.part")
        try {
          download(remote, headers, partial)
          // Another request for the same key may have finished first; its file is just as good.
          if (!partial.renameTo(destination) && !destination.exists()) throw IOException("$url could not be cached.")
        } finally {
          partial.delete()
        }
        describe(destination)
      }
    }
  }

  /** Streams `remote` into `file`, following redirects, including between http and https. */
  private fun download(remote: URL, headers: Map<String, String>, file: File) {
    var url = remote
    repeat(MAX_REDIRECTS + 1) {
      val connection = url.openConnection() as HttpURLConnection
      try {
        connection.instanceFollowRedirects = false
        connection.connectTimeout = 30_000
        connection.readTimeout = 30_000
        for ((name, value) in headers) connection.setRequestProperty(name, value)
        val status = connection.responseCode
        val location = connection.getHeaderField("Location")
        if (status in REDIRECTS && location != null) {
          url = URL(url, location)
          return@repeat
        }
        if (status !in 200..299) throw IOException("http $status: $remote returned $status.")
        connection.inputStream.use { input -> file.outputStream().use { input.copyTo(it) } }
        return
      } finally {
        connection.disconnect()
      }
    }
    throw IOException("$remote redirected more than $MAX_REDIRECTS times.")
  }

  override fun probe(path: String): Promise<CachedImageFile> =
    Promise.async {
      withContext(Dispatchers.IO) {
        val file = File(path)
        if (!file.exists()) throw IOException("$path does not exist.")
        describe(file)
      }
    }

  override fun read(path: String): Promise<ArrayBuffer> =
    Promise.async { withContext(Dispatchers.IO) { ArrayBuffer.copy(File(path).readBytes()) } }

  override fun cachedPath(key: String): String? = cachedFile(key).takeIf { it.exists() }?.path

  override fun clear(): Promise<Unit> =
    Promise.async {
      withContext(Dispatchers.IO) {
        folder.deleteRecursively()
        Unit
      }
    }

  companion object : HybridImageCacheSpec.Companion {
    private const val MAX_REDIRECTS = 10
    private val REDIRECTS = setOf(301, 302, 303, 307, 308)

    override fun constructor() = HybridImageCache()
  }
}

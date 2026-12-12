package com.margelo.nitro.filesystem

import android.net.Uri
import android.os.SystemClock
import com.margelo.nitro.core.ArrayBuffer
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callAndForget
import com.margelo.nitro.core.Promise
import com.margelo.nitro.renderer.AndroidHost
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicBoolean
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/** An error whose message starts with the code the JavaScript side reads. */
private class FileSystemException(code: String, message: String) : Exception("$code: $message")

/** The file a `file://` string names, or a failure for anything else. */
private fun fileOf(uri: String): File {
  val parsed = Uri.parse(uri)
  val path = parsed.path
  if (parsed.scheme != "file" || path.isNullOrEmpty()) throw FileSystemException("io", "$uri is not a file:// URL.")
  return File(path)
}

/** The `file://` string of a file, with a trailing slash for a directory. */
private fun uriOf(file: File, directory: Boolean = file.isDirectory): String {
  val string = Uri.fromFile(file).toString()
  return if (directory && !string.endsWith("/")) "$string/" else string
}

/** Runs file work on the I/O dispatcher, turning I/O failures into coded errors. */
private fun <T> io(uri: String, body: () -> T): Promise<T> =
  Promise.async {
    withContext(Dispatchers.IO) {
      try {
        body()
      } catch (error: FileSystemException) {
        throw error
      } catch (error: java.io.FileNotFoundException) {
        throw FileSystemException("not-found", "$uri does not exist.")
      } catch (error: Exception) {
        throw FileSystemException("io", "$uri: ${error.message ?: error.javaClass.simpleName}")
      }
    }
  }

/** Files in the app's own storage with `java.io`, and downloads with `HttpURLConnection`. */
class HybridFileSystem : HybridFileSystemSpec() {
  /** Running downloads by id, each with the flag that cancels it. */
  private val downloads = ConcurrentHashMap<String, AtomicBoolean>()

  override val documentDirectory: String
    get() = uriOf(AndroidHost.context.filesDir, directory = true)

  override val cacheDirectory: String
    get() = uriOf(AndroidHost.context.cacheDir, directory = true)

  override fun readText(uri: String): Promise<String> {
    val file = fileOf(uri)
    return io(uri) { requireFile(file, uri).readText(Charsets.UTF_8) }
  }

  override fun writeText(uri: String, text: String, append: Boolean): Promise<Unit> {
    val file = fileOf(uri)
    return io(uri) { write(file, text.toByteArray(Charsets.UTF_8), append) }
  }

  override fun readBytes(uri: String): Promise<ArrayBuffer> {
    val file = fileOf(uri)
    return io(uri) { ArrayBuffer.copy(requireFile(file, uri).readBytes()) }
  }

  override fun writeBytes(uri: String, data: ArrayBuffer, append: Boolean): Promise<Unit> {
    val file = fileOf(uri)
    // Copied now: the buffer belongs to JavaScript and may change after this call returns.
    val bytes = data.toByteArray()
    return io(uri) { write(file, bytes, append) }
  }

  override fun remove(uri: String, recursive: Boolean): Promise<Unit> {
    val file = fileOf(uri)
    return io(uri) {
      if (!file.exists()) throw FileSystemException("not-found", "$uri does not exist.")
      if (file.isDirectory && !recursive && !file.list().isNullOrEmpty())
        throw FileSystemException("io", "$uri is a directory that is not empty; pass recursive to delete it.")
      val deleted = if (file.isDirectory) file.deleteRecursively() else file.delete()
      if (!deleted) throw FileSystemException("io", "$uri could not be deleted.")
    }
  }

  override fun list(uri: String): Promise<Array<NativeFileEntry>> {
    val file = fileOf(uri)
    return io(uri) {
      if (!file.exists()) throw FileSystemException("not-found", "$uri does not exist.")
      if (!file.isDirectory) throw FileSystemException("not-a-directory", "$uri is a file.")
      val children = file.listFiles() ?: throw FileSystemException("io", "$uri could not be listed.")
      children
        .sortedBy { it.name }
        .map { child ->
          val directory = child.isDirectory
          NativeFileEntry(
            name = child.name,
            uri = uriOf(child, directory),
            isDirectory = directory,
            size = if (directory) 0.0 else child.length().toDouble(),
            modifiedAt = child.lastModified().toDouble(),
          )
        }
        .toTypedArray()
    }
  }

  override fun info(uri: String): Promise<NativeFileInfo> {
    val file = fileOf(uri)
    return io(uri) {
      if (!file.exists()) NativeFileInfo(exists = false, isDirectory = false, size = 0.0, modifiedAt = 0.0)
      else
        NativeFileInfo(
          exists = true,
          isDirectory = file.isDirectory,
          size = if (file.isDirectory) 0.0 else file.length().toDouble(),
          modifiedAt = file.lastModified().toDouble(),
        )
    }
  }

  override fun makeDirectory(uri: String, intermediates: Boolean): Promise<Unit> {
    val file = fileOf(uri)
    return io(uri) {
      if (file.exists()) {
        if (file.isDirectory && intermediates) return@io
        throw FileSystemException("exists", "$uri already exists.")
      }
      val parent = file.parentFile
      if (!intermediates && parent != null && !parent.isDirectory)
        throw FileSystemException("not-found", "${uriOf(parent, true)} does not exist.")
      val made = if (intermediates) file.mkdirs() else file.mkdir()
      if (!made) throw FileSystemException("io", "$uri could not be created.")
    }
  }

  override fun copy(from: String, to: String): Promise<Unit> {
    val source = fileOf(from)
    val destination = fileOf(to)
    return io(from) {
      if (!source.exists()) throw FileSystemException("not-found", "$from does not exist.")
      if (destination.exists()) throw FileSystemException("exists", "$to already exists.")
      if (!source.copyRecursively(destination)) throw FileSystemException("io", "$from could not be copied.")
    }
  }

  override fun move(from: String, to: String): Promise<Unit> {
    val source = fileOf(from)
    val destination = fileOf(to)
    return io(from) {
      if (!source.exists()) throw FileSystemException("not-found", "$from does not exist.")
      if (destination.exists()) throw FileSystemException("exists", "$to already exists.")
      // A rename fails across file systems; copy and delete then.
      if (!source.renameTo(destination)) {
        if (!source.copyRecursively(destination)) throw FileSystemException("io", "$from could not be moved.")
        source.deleteRecursively()
      }
    }
  }

  override fun download(
    id: String,
    url: String,
    to: String,
    headers: Map<String, String>,
    progressIntervalMs: Double,
    onProgress: Callback<(loaded: Double, total: Double) -> Unit>,
  ): Promise<NativeDownloadResult> {
    val remote = URL(url)
    if (remote.protocol != "http" && remote.protocol != "https")
      throw FileSystemException("network", "$url is not an http(s) URL.")
    val destination = fileOf(to)
    val cancelled = AtomicBoolean(false)
    downloads[id] = cancelled
    return Promise.async {
      withContext(Dispatchers.IO) {
        val partial = File(destination.parentFile ?: AndroidHost.context.cacheDir, ".${destination.name}.${id}.part")
        try {
          fetch(remote, headers, partial, cancelled, progressIntervalMs.toLong(), onProgress).also {
            destination.parentFile?.mkdirs()
            if (destination.exists()) destination.delete()
            if (!partial.renameTo(destination)) {
              partial.copyTo(destination, overwrite = true)
              partial.delete()
            }
          }
        } catch (error: Exception) {
          partial.delete()
          throw when {
            cancelled.get() -> FileSystemException("cancelled", "The download was cancelled.")
            error is FileSystemException -> error
            else -> FileSystemException("network", error.message ?: error.javaClass.simpleName)
          }
        } finally {
          downloads.remove(id)
        }
      }
    }
  }

  override fun cancelDownload(id: String) {
    downloads[id]?.set(true)
  }

  /** Streams `remote` into `partial`, reporting progress at most every `intervalMs`. */
  private fun fetch(
    remote: URL,
    headers: Map<String, String>,
    partial: File,
    cancelled: AtomicBoolean,
    intervalMs: Long,
    onProgress: Callback<(loaded: Double, total: Double) -> Unit>,
  ): NativeDownloadResult {
    val connection = remote.openConnection() as HttpURLConnection
    try {
      connection.instanceFollowRedirects = true
      connection.connectTimeout = 30_000
      connection.readTimeout = 30_000
      for ((name, value) in headers) connection.setRequestProperty(name, value)
      val status = connection.responseCode
      if (status !in 200..299) throw FileSystemException("http $status", "$remote returned $status.")
      val total = connection.contentLengthLong.takeIf { it > 0 } ?: -1L
      var loaded = 0L
      var lastReport = 0L
      partial.parentFile?.mkdirs()
      connection.inputStream.use { input ->
        FileOutputStream(partial).use { output ->
          val buffer = ByteArray(64 * 1024)
          while (true) {
            if (cancelled.get()) throw IOException("cancelled")
            val read = input.read(buffer)
            if (read < 0) break
            output.write(buffer, 0, read)
            loaded += read
            val now = SystemClock.elapsedRealtime()
            if (now - lastReport >= intervalMs) {
              lastReport = now
              onProgress.callAndForget(loaded.toDouble(), total.toDouble())
            }
          }
        }
      }
      onProgress.callAndForget(loaded.toDouble(), if (total > 0) total.toDouble() else loaded.toDouble())
      return NativeDownloadResult(status = status.toDouble(), size = loaded.toDouble())
    } finally {
      connection.disconnect()
    }
  }

  private fun requireFile(file: File, uri: String): File {
    if (!file.exists()) throw FileSystemException("not-found", "$uri does not exist.")
    if (file.isDirectory) throw FileSystemException("is-a-directory", "$uri is a directory.")
    return file
  }

  private fun write(file: File, bytes: ByteArray, append: Boolean) {
    if (file.isDirectory) throw FileSystemException("is-a-directory", "${uriOf(file)} is a directory.")
    val parent = file.parentFile
    if (parent != null && !parent.isDirectory) throw FileSystemException("not-found", "${uriOf(parent, true)} does not exist.")
    if (append) {
      FileOutputStream(file, true).use { it.write(bytes) }
    } else {
      // Written beside the file and renamed over it, so a reader never sees half a file.
      val temporary = File(parent, ".${file.name}.tmp")
      FileOutputStream(temporary).use { it.write(bytes) }
      if (!temporary.renameTo(file)) {
        temporary.delete()
        throw FileSystemException("io", "${uriOf(file)} could not be written.")
      }
    }
  }

  companion object : HybridFileSystemSpec.Companion {
    override fun constructor() = HybridFileSystem()
  }
}

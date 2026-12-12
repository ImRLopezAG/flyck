package com.margelo.nitro.filesystem

import android.net.Uri
import android.os.SystemClock
import com.margelo.nitro.core.ArrayBuffer
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callAndForget
import com.margelo.nitro.core.Promise
import com.margelo.nitro.renderer.AndroidHost
import java.io.File
import java.io.FileNotFoundException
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
      } catch (error: FileNotFoundException) {
        // Also thrown for a file that exists but cannot be opened, such as without permission.
        val missing = runCatching { !fileOf(uri).exists() }.getOrDefault(false)
        throw if (missing) FileSystemException("not-found", "$uri does not exist.")
        else FileSystemException("io", "$uri: ${error.message ?: "could not be opened"}")
      } catch (error: Exception) {
        throw FileSystemException("io", "$uri: ${error.message ?: error.javaClass.simpleName}")
      }
    }
  }

/** Files in the app's own storage with `java.io`, and downloads with `HttpURLConnection`. */
class HybridFileSystem : HybridFileSystemSpec() {
  /** A running download: the flag that cancels it, and its open connection, closed on cancel to abort a blocked read. */
  private class Running {
    val cancelled = AtomicBoolean(false)
    @Volatile var connection: HttpURLConnection? = null
  }

  private val downloads = ConcurrentHashMap<String, Running>()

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
      requireExists(file, uri)
      val directory = file.isDirectory
      if (directory && !recursive && !file.list().isNullOrEmpty())
        throw FileSystemException("io", "$uri is a directory that is not empty; pass recursive to delete it.")
      val deleted = if (directory) file.deleteRecursively() else file.delete()
      if (!deleted) throw FileSystemException("io", "$uri could not be deleted.")
    }
  }

  override fun list(uri: String): Promise<Array<NativeFileEntry>> {
    val file = fileOf(uri)
    return io(uri) {
      requireExists(file, uri)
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
      if (!file.exists()) {
        NativeFileInfo(exists = false, isDirectory = false, size = 0.0, modifiedAt = 0.0)
      } else {
        val directory = file.isDirectory
        NativeFileInfo(
          exists = true,
          isDirectory = directory,
          size = if (directory) 0.0 else file.length().toDouble(),
          modifiedAt = file.lastModified().toDouble(),
        )
      }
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
      requireTransfer(source, from, destination, to)
      if (!source.copyRecursively(destination)) throw FileSystemException("io", "$from could not be copied.")
    }
  }

  override fun move(from: String, to: String): Promise<Unit> {
    val source = fileOf(from)
    val destination = fileOf(to)
    return io(from) {
      requireTransfer(source, from, destination, to)
      // A rename fails across file systems; copy and delete then.
      if (!source.renameTo(destination)) {
        if (!source.copyRecursively(destination)) throw FileSystemException("io", "$from could not be moved.")
        if (!source.deleteRecursively())
          throw FileSystemException("io", "$from was copied to $to, but could not be deleted afterwards.")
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
    if (destination.isDirectory) throw FileSystemException("is-a-directory", "$to is a directory.")
    val running = Running()
    downloads[id] = running
    return Promise.async {
      withContext(Dispatchers.IO) {
        val partial = File(destination.parentFile ?: AndroidHost.context.cacheDir, ".${destination.name}.${id}.part")
        try {
          val result =
            try {
              fetch(remote, headers, partial, running, progressIntervalMs.toLong(), onProgress)
            } catch (error: Exception) {
              throw when {
                running.cancelled.get() -> FileSystemException("cancelled", "The download was cancelled.")
                error is FileSystemException -> error
                else -> FileSystemException("network", error.message ?: error.javaClass.simpleName)
              }
            }
          if (destination.isDirectory) throw FileSystemException("is-a-directory", "$to is a directory.")
          destination.parentFile?.mkdirs()
          // A rename replaces an existing file in one step, so the old file stays until the new one is complete.
          if (!partial.renameTo(destination)) {
            try {
              partial.copyTo(destination, overwrite = true)
            } catch (error: Exception) {
              throw FileSystemException("io", "$to could not be written: ${error.message ?: error.javaClass.simpleName}")
            }
          }
          result
        } finally {
          partial.delete()
          downloads.remove(id)
        }
      }
    }
  }

  override fun cancelDownload(id: String) {
    val running = downloads[id] ?: return
    running.cancelled.set(true)
    running.connection?.disconnect()
  }

  /** Opens `remote`, following redirects, including between http and https, which `HttpURLConnection` won't. */
  private fun open(remote: URL, headers: Map<String, String>, running: Running): HttpURLConnection {
    var url = remote
    repeat(MAX_REDIRECTS + 1) {
      val connection = url.openConnection() as HttpURLConnection
      running.connection = connection
      if (running.cancelled.get()) throw IOException("cancelled")
      connection.instanceFollowRedirects = false
      connection.connectTimeout = 30_000
      connection.readTimeout = 30_000
      for ((name, value) in headers) connection.setRequestProperty(name, value)
      val status = connection.responseCode
      val location = connection.getHeaderField("Location")
      if (status !in REDIRECTS || location == null) return connection
      connection.disconnect()
      url = URL(url, location)
      if (url.protocol != "http" && url.protocol != "https")
        throw FileSystemException("network", "$remote redirected to $url, which is not http(s).")
    }
    throw FileSystemException("network", "$remote redirected more than $MAX_REDIRECTS times.")
  }

  /** Streams `remote` into `partial`, reporting progress at most every `intervalMs`. */
  private fun fetch(
    remote: URL,
    headers: Map<String, String>,
    partial: File,
    running: Running,
    intervalMs: Long,
    onProgress: Callback<(loaded: Double, total: Double) -> Unit>,
  ): NativeDownloadResult {
    val connection = open(remote, headers, running)
    try {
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
            if (running.cancelled.get()) throw IOException("cancelled")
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

  private fun requireExists(file: File, uri: String) {
    if (!file.exists()) throw FileSystemException("not-found", "$uri does not exist.")
  }

  private fun requireAbsent(file: File, uri: String) {
    if (file.exists()) throw FileSystemException("exists", "$uri already exists.")
  }

  /** A copy or move from `source` to `destination` can go ahead: the source exists, the destination doesn't, its folder does, and it isn't inside the source. */
  private fun requireTransfer(source: File, from: String, destination: File, to: String) {
    requireExists(source, from)
    requireAbsent(destination, to)
    val parent = destination.parentFile
    if (parent != null && !parent.isDirectory) throw FileSystemException("not-found", "${uriOf(parent, true)} does not exist.")
    if (destination.canonicalPath.startsWith(source.canonicalPath + File.separator))
      throw FileSystemException("io", "$to is inside $from.")
  }

  private fun requireFile(file: File, uri: String): File {
    requireExists(file, uri)
    if (file.isDirectory) throw FileSystemException("is-a-directory", "$uri is a directory.")
    return file
  }

  private fun write(file: File, bytes: ByteArray, append: Boolean) {
    if (file.isDirectory) throw FileSystemException("is-a-directory", "${uriOf(file)} is a directory.")
    val parent = file.parentFile
    if (parent != null && !parent.isDirectory) throw FileSystemException("not-found", "${uriOf(parent, true)} does not exist.")
    if (append) {
      file.appendBytes(bytes)
    } else {
      // Written beside the file and renamed over it, so a reader never sees half a file. Each write
      // has its own temporary file, so two writes to one file never mix their bytes.
      val temporary = File.createTempFile(".${file.name}.", ".tmp", parent)
      try {
        temporary.writeBytes(bytes)
        if (!temporary.renameTo(file)) throw FileSystemException("io", "${uriOf(file)} could not be written.")
      } finally {
        temporary.delete()
      }
    }
  }

  companion object : HybridFileSystemSpec.Companion {
    private const val MAX_REDIRECTS = 10
    private val REDIRECTS = setOf(301, 302, 303, 307, 308)

    override fun constructor() = HybridFileSystem()
  }
}

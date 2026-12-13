package com.margelo.nitro.flyck_tasks

import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.io.RandomAccessFile
import java.net.HttpURLConnection
import java.net.URL
import java.nio.file.Files
import java.nio.file.StandardCopyOption
import org.json.JSONObject

/**
 * What a partial download holds: the first [length] bytes, flushed to disk, of the [total]-byte
 * entity the strong validator [etag] names at [url].
 */
internal data class DownloadCheckpoint(val url: String, val etag: String, val total: Long, val length: Long) {
  fun toJson(): String =
    JSONObject().put("url", url).put("etag", etag).put("total", total).put("length", length).toString()

  companion object {
    fun parse(text: String): DownloadCheckpoint? =
      runCatching {
          val json = JSONObject(text)
          DownloadCheckpoint(json.getString("url"), json.getString("etag"), json.getLong("total"), json.getLong("length"))
        }
        .getOrNull()
        ?.takeIf { it.total > 0 && it.length in 0..it.total && DownloadRanges.strongValidator(it.etag) == it.etag }
  }
}

/** The HTTP checks that decide whether bytes may be appended to a checkpoint. */
internal object DownloadRanges {
  private val contentRange = Regex("""^bytes (\d+)-(\d+)/(\d+)$""")

  /** The ETag when it is a strong validator: weak ones (`W/`) may name different bytes. */
  private val strongTag = Regex(""""[!#-~\x80-\xFF]*"""")
  fun strongValidator(etag: String?): String? = etag?.trim()?.takeIf { strongTag.matches(it) }

  /** `bytes start-end/total` as its three numbers, or null when it is anything else. */
  fun parseContentRange(value: String?): Triple<Long, Long, Long>? {
    val match = contentRange.matchEntire(value?.trim() ?: return null) ?: return null
    val (start, end, total) = match.destructured
    return Triple(start.toLongOrNull() ?: return null, end.toLongOrNull() ?: return null, total.toLongOrNull() ?: return null)
  }

  /**
   * Why a 206 response cannot continue [checkpoint], or null when it carries exactly the bytes
   * after it, through the end, of the same entity.
   */
  fun rangeMismatch(checkpoint: DownloadCheckpoint, contentRange: String?, etag: String?, contentLength: Long): String? {
    val validator = strongValidator(etag) ?: return "the response has no strong ETag"
    if (validator != checkpoint.etag) return "the ETag changed from ${checkpoint.etag} to $validator"
    val (start, end, total) = parseContentRange(contentRange) ?: return "the Content-Range \"$contentRange\" is not a byte range"
    if (start != checkpoint.length) return "the range starts at $start, not ${checkpoint.length}"
    if (total != checkpoint.total) return "the length changed from ${checkpoint.total} to $total"
    if (end != total - 1) return "the range ends at $end, not ${total - 1}"
    if (contentLength >= 0 && contentLength != end - start + 1) return "Content-Length $contentLength does not match the range"
    return null
  }
}

/** Thrown when a download stopped before its end; its checkpoint lets the next attempt resume. */
internal class DownloadInterrupted(message: String, cause: Throwable? = null) : IOException(message, cause)

/** Thrown when a download cannot finish safely; the destination is untouched. */
internal class DownloadFailed(message: String) : IOException(message)

/**
 * Downloads [url] into [target] through `<target>.flyck-part`, checkpointing in
 * `<target>.flyck-part.json` every [checkpointBytes]. A later run resumes from the checkpoint only
 * when the server returns the exact remaining range of the same entity (same strong ETag, same
 * total); anything else discards the partial bytes and starts over, so the file never mixes two
 * versions. [target] is replaced atomically, and only by a complete file of the expected length.
 */
internal class ResumableDownload(
  private val url: String,
  private val target: File,
  private val headers: Map<String, String>,
  private val isStopped: () -> Boolean,
  private val checkpointBytes: Long = 4L shl 20,
  private val maxRestarts: Int = 3,
) {
  val part = File(target.path + ".flyck-part")
  val meta = File(target.path + ".flyck-part.json")

  /** The final HTTP status. Throws [DownloadInterrupted] to retry later, [DownloadFailed] to give up. */
  fun run(): Int {
    // One download per destination at a time, even while a replaced run is still stopping.
    synchronized(lockFor(target)) {
      var restarts = 0
      while (true) {
        when (val outcome = attempt()) {
          is Outcome.Done -> return outcome.status
          is Outcome.HttpError -> return outcome.status
          is Outcome.Restart -> {
            discard()
            if (++restarts > maxRestarts) throw DownloadFailed("The download kept changing: ${outcome.reason}.")
          }
        }
      }
    }
  }

  private sealed interface Outcome {
    data class Done(val status: Int) : Outcome
    data class HttpError(val status: Int) : Outcome
    data class Restart(val reason: String) : Outcome
  }

  /** The checkpoint, when it is for this URL and the partial file holds at least its bytes. */
  private fun checkpoint(): DownloadCheckpoint? {
    val saved = runCatching { DownloadCheckpoint.parse(meta.readText()) }.getOrNull()
    if (saved == null || saved.url != url || part.length() < saved.length) {
      discard()
      return null
    }
    return saved
  }

  private fun attempt(): Outcome {
    val checkpoint = checkpoint()
    val connection = URL(url).openConnection() as HttpURLConnection
    try {
      for ((name, value) in headers) connection.setRequestProperty(name, value)
      // Transparent gzip would hide the entity's length and make byte ranges meaningless.
      connection.setRequestProperty("Accept-Encoding", "identity")
      if (checkpoint != null && checkpoint.length > 0) {
        connection.setRequestProperty("Range", "bytes=${checkpoint.length}-")
        connection.setRequestProperty("If-Range", checkpoint.etag)
      }
      val status = connection.responseCode
      val etag = connection.getHeaderField("ETag")
      val length = connection.getHeaderField("Content-Length")?.trim()?.toLongOrNull() ?: -1L
      val offset: Long
      val total: Long
      when {
        status == 206 -> {
          if (checkpoint == null || checkpoint.length == 0L) return Outcome.Restart("the server sent a range nobody asked for")
          val mismatch = DownloadRanges.rangeMismatch(checkpoint, connection.getHeaderField("Content-Range"), etag, length)
          if (mismatch != null) return Outcome.Restart(mismatch)
          offset = checkpoint.length
          total = checkpoint.total
        }
        status == 416 && checkpoint != null -> return Outcome.Restart("the server refused the range")
        status in 200..299 && status != 200 -> throw DownloadFailed("Unexpected download status $status")
        status == 200 -> {
          // The whole entity: new, changed (If-Range failed), or the server ignores ranges.
          if (checkpoint != null) discard()
          offset = 0
          total = length
        }
        // An error keeps the checkpoint for a later attempt; the destination is untouched.
        else -> return Outcome.HttpError(status)
      }
      val validator = DownloadRanges.strongValidator(etag)
      // Only an entity a strong validator names, with a known length, can resume later.
      val resumable = validator != null && total > 0
      append(connection, offset, total, if (resumable) validator else null)
      place()
      return Outcome.Done(status)
    } finally {
      connection.disconnect()
    }
  }

  /** Streams the body onto the checkpoint's bytes, checkpointing as it goes. */
  private fun append(connection: HttpURLConnection, offset: Long, total: Long, validator: String?) {
    target.parentFile?.mkdirs()
    // Bytes past the checkpoint were never verified as flushed; drop them before appending.
    RandomAccessFile(part, "rw").use { it.setLength(offset) }
    if (validator != null) save(DownloadCheckpoint(url, validator, total, offset)) else meta.delete()
    var written = offset
    var saved = offset
    FileOutputStream(part, true).use { output ->
      val buffer = ByteArray(64 shl 10)
      try {
        connection.inputStream.use { input ->
          while (true) {
            if (isStopped()) {
              output.fd.sync()
              if (validator != null) save(DownloadCheckpoint(url, validator, total, written))
              throw DownloadInterrupted("The download was stopped at $written bytes.")
            }
            val read = input.read(buffer)
            if (read < 0) break
            if (total >= 0 && written + read > total) throw DownloadFailed("The server sent more than its $total bytes.")
            output.write(buffer, 0, read)
            written += read
            if (validator != null && written - saved >= checkpointBytes) {
              output.fd.sync()
              save(DownloadCheckpoint(url, validator, total, written))
              saved = written
            }
          }
        }
      } catch (error: IOException) {
        if (error is DownloadFailed || error is DownloadInterrupted) throw error
        output.fd.sync()
        if (validator != null) save(DownloadCheckpoint(url, validator, total, written))
        throw DownloadInterrupted("The download stopped at $written of ${if (total >= 0) total else "?"} bytes.", error)
      }
      output.fd.sync()
    }
    if (total >= 0 && written != total) {
      if (validator != null) save(DownloadCheckpoint(url, validator, total, written))
      throw DownloadInterrupted("The connection ended at $written of $total bytes.")
    }
  }

  /** Atomically replaces the destination with the verified file. */
  private fun place() {
    if (isStopped()) throw DownloadInterrupted("The download was stopped before it was placed.")
    Files.move(part.toPath(), target.toPath(), StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE)
    meta.delete()
  }

  /** Writes the checkpoint atomically, so a crash leaves the old one or the new one. */
  private fun save(checkpoint: DownloadCheckpoint) {
    val temporary = File(meta.path + ".tmp")
    FileOutputStream(temporary).use { output ->
      output.write(checkpoint.toJson().toByteArray())
      output.fd.sync()
    }
    Files.move(temporary.toPath(), meta.toPath(), StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE)
  }

  private fun discard() {
    part.delete()
    meta.delete()
  }

  companion object {
    private val locks = Array(64) { Any() }

    private fun lockFor(target: File): Any = locks[target.canonicalPath.hashCode() and (locks.size - 1)]
  }
}

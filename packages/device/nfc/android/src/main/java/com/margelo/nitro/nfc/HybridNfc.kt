package com.margelo.nitro.nfc

import android.app.Activity
import android.nfc.FormatException
import android.nfc.NdefMessage
import android.nfc.NdefRecord
import android.nfc.NfcAdapter
import android.nfc.Tag
import android.nfc.tech.Ndef
import android.nfc.tech.NdefFormatable
import android.os.Handler
import android.os.Looper
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleOwner
import com.margelo.nitro.core.ArrayBuffer
import com.margelo.nitro.core.Promise
import com.margelo.nitro.core.RuntimeResources
import com.margelo.nitro.renderer.AndroidHost
import java.io.IOException
import java.util.concurrent.atomic.AtomicBoolean

/** An error whose message starts with the code the JavaScript side reads. */
private class NfcException(code: String, message: String) : Exception("$code: $message")

private fun nativeRecord(record: NdefRecord) =
  NativeNdefRecord(
    tnf = record.tnf.toDouble(),
    type = ArrayBuffer.copy(record.type ?: ByteArray(0)),
    id = ArrayBuffer.copy(record.id ?: ByteArray(0)),
    payload = ArrayBuffer.copy(record.payload ?: ByteArray(0)),
  )

private fun hex(bytes: ByteArray) = bytes.joinToString("") { "%02x".format(it) }

/** Reader mode for every tag technology that can carry NDEF. */
private const val READER_FLAGS =
  NfcAdapter.FLAG_READER_NFC_A or NfcAdapter.FLAG_READER_NFC_B or NfcAdapter.FLAG_READER_NFC_F or
    NfcAdapter.FLAG_READER_NFC_V or NfcAdapter.FLAG_READER_NFC_BARCODE

/**
 * NDEF tags through reader mode. Reader mode needs the activity in the foreground, so a session
 * that is running when the app leaves it is cancelled rather than left waiting.
 */
class HybridNfc : HybridNfcSpec(), AutoCloseable {
  private val main = Handler(Looper.getMainLooper())
  private var session: Session? = null

  private inner class Session(
    val activity: Activity,
    val promise: Promise<NativeTag>,
  ) {
    val done = AtomicBoolean()
    val claimed = AtomicBoolean()
    var timeout: Runnable? = null
    var lifecycle: Lifecycle? = null
    val observer =
      object : DefaultLifecycleObserver {
        override fun onPause(owner: LifecycleOwner) {
          finish(Result.failure(NfcException("cancelled", "The app left the foreground.")))
        }
      }

    fun finish(result: Result<NativeTag>) {
      if (!done.compareAndSet(false, true)) return
      main.post {
        timeout?.let { main.removeCallbacks(it) }
        if (session === this) session = null
        lifecycle?.removeObserver(observer)
        runCatching { adapter?.disableReaderMode(activity) }
        result.onSuccess { promise.resolve(it) }.onFailure { promise.reject(it) }
      }
    }
  }

  init {
    runCatching { RuntimeResources.register(this) }
  }

  private val adapter: NfcAdapter?
    get() = NfcAdapter.getDefaultAdapter(AndroidHost.context)

  override fun isSupported(): Boolean = adapter != null

  override fun isEnabled(): Boolean = adapter?.isEnabled == true

  override fun read(alertMessage: String, timeoutMs: Double): Promise<NativeTag> = start(null, timeoutMs)

  override fun write(records: Array<NativeNdefRecord>, alertMessage: String, timeoutMs: Double): Promise<NativeTag> =
    start(records, timeoutMs)

  private fun start(records: Array<NativeNdefRecord>?, timeoutMs: Double): Promise<NativeTag> {
    val promise = Promise<NativeTag>()
    // Copied now: the buffers belong to JavaScript and may change after this call returns.
    val message =
      try {
        records?.let { list ->
          NdefMessage(
            list
              .map {
                NdefRecord(it.tnf.toInt().toShort(), it.type.toByteArray(), it.id.toByteArray(), it.payload.toByteArray())
              }
              .toTypedArray()
          )
        }
      } catch (error: IllegalArgumentException) {
        promise.reject(NfcException("io", error.message ?: "The records are not valid NDEF."))
        return promise
      }
    main.post {
      val adapter = adapter
      when {
        adapter == null -> return@post promise.reject(NfcException("unsupported", "This device has no NFC reader."))
        !adapter.isEnabled -> return@post promise.reject(NfcException("disabled", "NFC is turned off in Settings."))
        session != null -> return@post promise.reject(NfcException("busy", "An NFC session is already running."))
      }
      val activity = runCatching { AndroidHost.activity }.getOrNull()
      if (activity == null) return@post promise.reject(NfcException("cancelled", "The app is not in the foreground."))
      val next = Session(activity, promise)
      session = next
      (activity as? LifecycleOwner)?.lifecycle?.let {
        next.lifecycle = it
        it.addObserver(next.observer)
      }
      try {
        adapter!!.enableReaderMode(activity, { tag -> handle(next, tag, message) }, READER_FLAGS, null)
      } catch (error: RuntimeException) {
        next.finish(Result.failure(NfcException("io", error.message ?: "Could not start NFC reader mode.")))
        return@post
      }
      val timeout = Runnable {
        next.finish(Result.failure(NfcException("timeout", "No tag was found within ${timeoutMs.toLong()} ms.")))
      }
      next.timeout = timeout
      main.postDelayed(timeout, timeoutMs.toLong())
    }
    return promise
  }

  /** Runs on the reader thread: tag I/O blocks. */
  private fun handle(session: Session, tag: Tag, message: NdefMessage?) {
    if (session.done.get() || !session.claimed.compareAndSet(false, true)) return
    val techTypes = tag.techList.map { it.substringAfterLast('.') }.toTypedArray()
    val id = tag.id?.let(::hex)
    try {
      val ndef = Ndef.get(tag)
      if (ndef == null) {
        val formatable = NdefFormatable.get(tag)
        if (message != null && formatable != null) {
          formatable.use {
            it.connect()
            if (session.done.get()) return
            it.format(message)
          }
          val maxSize = message.byteArrayLength.toDouble()
          session.finish(Result.success(NativeTag(id, techTypes, message.records.map(::nativeRecord).toTypedArray(), true, maxSize)))
          return
        }
        session.finish(Result.failure(NfcException("not-ndef", "The tag does not hold NDEF data.")))
        return
      }
      ndef.use {
        it.connect()
        if (message != null) {
          if (!it.isWritable) throw NfcException("read-only", "The tag can't be written.")
          if (message.byteArrayLength > it.maxSize)
            throw NfcException("too-large", "The message needs ${message.byteArrayLength} bytes; the tag holds ${it.maxSize}.")
          if (session.done.get()) return
          it.writeNdefMessage(message)
          session.finish(
            Result.success(
              NativeTag(id, techTypes, message.records.map(::nativeRecord).toTypedArray(), true, it.maxSize.toDouble())
            )
          )
        } else {
          val read = it.ndefMessage ?: it.cachedNdefMessage
          val records = read?.records?.map(::nativeRecord)?.toTypedArray() ?: emptyArray()
          session.finish(Result.success(NativeTag(id, techTypes, records, it.isWritable, it.maxSize.toDouble())))
        }
      }
    } catch (error: NfcException) {
      session.finish(Result.failure(error))
    } catch (error: FormatException) {
      session.finish(Result.failure(NfcException("io", error.message ?: "The tag's NDEF data is malformed.")))
    } catch (error: IOException) {
      // Most often the tag moved away mid-transfer.
      session.finish(Result.failure(NfcException("io", error.message ?: "The tag moved away.")))
    } catch (error: Exception) {
      session.finish(Result.failure(NfcException("io", error.message ?: error.javaClass.simpleName)))
    }
  }

  override fun cancel() {
    main.post { session?.finish(Result.failure(NfcException("cancelled", "The scan was cancelled."))) }
  }

  /** The runtime that made this object closed: a running session ends. */
  override fun close() = cancel()

  companion object : HybridNfcSpec.Companion {
    override fun constructor() = HybridNfc()
  }
}

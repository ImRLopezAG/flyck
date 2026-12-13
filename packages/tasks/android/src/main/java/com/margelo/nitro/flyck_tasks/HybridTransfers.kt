package com.margelo.nitro.flyck_tasks

import android.content.Context
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.util.Log
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callAndForget
import com.margelo.nitro.flyck.AppContext
import com.margelo.nitro.flyck.BACKGROUND_TAG
import com.margelo.nitro.flyck.RuntimeListeners
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject

/** Keeps each transfer result in shared preferences until JavaScript acknowledges it. */
internal object TransferStore {
  private const val PREFERENCES = "flyck.transfers"
  private const val KEPT = "kept"
  private val main = Handler(Looper.getMainLooper())
  private var listener: ((TransferResult) -> Unit)? = null

  /** Forgets [current], set by a runtime that closed, unless a newer listener replaced it. */
  @Synchronized
  fun clearListener(current: (TransferResult) -> Unit) {
    if (listener === current) listener = null
  }

  @Synchronized
  fun setListener(context: Context, next: (TransferResult) -> Unit) {
    listener = next
    val preferences = context.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE)
    val kept = JSONArray(preferences.getString(KEPT, "[]"))
    for (index in 0 until kept.length()) next(result(kept.getJSONObject(index)))
  }

  @Synchronized
  fun finish(context: Context, json: JSONObject) {
    val preferences = context.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE)
    val kept = JSONArray(preferences.getString(KEPT, "[]")).put(json)
    preferences.edit().putString(KEPT, kept.toString()).commit()
    val current = listener ?: return
    main.post { current(result(json)) }
  }

  /** Forgets the kept results of [id], once an app subscriber received them. */
  @Synchronized
  fun acknowledge(context: Context, id: String) {
    val preferences = context.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE)
    val kept = JSONArray(preferences.getString(KEPT, "[]"))
    val rest = JSONArray()
    for (index in 0 until kept.length()) kept.getJSONObject(index).let { if (it.getString("id") != id) rest.put(it) }
    preferences.edit().putString(KEPT, rest.toString()).commit()
  }

  private fun result(json: JSONObject) =
    TransferResult(
      json.getString("id"),
      if (json.getString("kind") == "upload") TransferKind.UPLOAD else TransferKind.DOWNLOAD,
      json.getBoolean("ok"),
      json.getInt("status").toDouble(),
      json.getString("file"),
      if (json.isNull("error")) null else json.getString("error"),
    )
}

class HybridTransfers : HybridTransfersSpec() {
  override fun start(request: TransferRequest) {
    val scheme = Uri.parse(request.url).scheme
    require(scheme == "https" || scheme == "http") { "transfers: ${request.url} is not an http or https URL." }
    require(".." !in request.file.split("/")) { "transfers: file may not contain \"..\"." }
    val headers = JSONObject()
    request.headerNames.zip(request.headerValues).forEach { (name, value) -> headers.put(name, value) }
    val work =
      OneTimeWorkRequestBuilder<TransferWorker>()
        .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
        .setInputData(
          workDataOf(
            "id" to request.id,
            "kind" to if (request.kind == TransferKind.UPLOAD) "upload" else "download",
            "url" to request.url,
            "file" to request.file,
            "method" to request.method,
            "headers" to headers.toString(),
          )
        )
        .build()
    WorkManager.getInstance(AppContext.value)
      .enqueueUniqueWork(TransferWorker.workName(request.id), ExistingWorkPolicy.REPLACE, work)
  }

  /**
   * Stops the transfer without a result: a cancelled worker reports nothing (see
   * [TransferWorker.doWork]), and `start` with the same id replaces the running one the same way,
   * so only the new transfer reports.
   */
  override fun cancel(id: String) {
    WorkManager.getInstance(AppContext.value).cancelUniqueWork(TransferWorker.workName(id))
  }

  override fun setListener(listener: Callback<(result: TransferResult) -> Unit>) {
    val receive: (TransferResult) -> Unit = { result -> listener.callAndForget(result) }
    TransferStore.setListener(AppContext.value, receive)
    // Results that finish while no runtime listens are kept for the next one's listener.
    RuntimeListeners.add { TransferStore.clearListener(receive) }
  }

  override fun acknowledge(id: String) = TransferStore.acknowledge(AppContext.value, id)

  companion object : HybridTransfersSpec.Companion {
    override fun constructor() = HybridTransfers()
  }
}

/** Runs one transfer, which WorkManager continues across process death. */
class TransferWorker(context: Context, parameters: WorkerParameters) : CoroutineWorker(context, parameters) {
  override suspend fun doWork(): Result {
    val id = inputData.getString("id") ?: return Result.failure()
    val kind = inputData.getString("kind") ?: "download"
    val file = inputData.getString("file") ?: return Result.failure()
    // Long transfers run as a data-sync foreground service; Android may refuse it from the background.
    runCatching { setForeground(backgroundForegroundInfo(applicationContext, id.hashCode())) }
    val outcome =
      try {
        withContext(Dispatchers.IO) { runCatching { transfer(kind, file) } }
      } catch (cancelled: kotlinx.coroutines.CancellationException) {
        return Result.success()
      }
    // Cancelled, or replaced by a new start with the same id: the stopped run reports nothing, so
    // JavaScript sees no failure for a transfer it cancelled or restarted. A download keeps its
    // checkpoint, so starting it again resumes.
    if (isStopped) return Result.success()
    val failure = outcome.exceptionOrNull()
    // A download cut short keeps its verified bytes; WorkManager retries it with backoff.
    if (failure is DownloadInterrupted && runAttemptCount < MAX_ATTEMPTS) {
      Log.i(BACKGROUND_TAG, "Transfer $id paused and will resume: ${failure.message}")
      return Result.retry()
    }
    val status = outcome.getOrNull() ?: 0
    val error = failure?.let { it.message ?: it.toString() } ?: if (status in 200..299) null else "HTTP $status"
    if (error != null) Log.i(BACKGROUND_TAG, "Transfer $id failed: $error")
    TransferStore.finish(
      applicationContext,
      JSONObject()
        .put("id", id)
        .put("kind", kind)
        .put("ok", error == null)
        .put("status", status)
        .put("file", file)
        .put("error", error ?: JSONObject.NULL),
    )
    return Result.success()
  }

  /** The HTTP status, after streaming the body into or out of [file]. */
  private fun transfer(kind: String, file: String): Int {
    val target =
      when {
        file.startsWith("file://") -> File(checkNotNull(Uri.parse(file).path))
        file.startsWith("/") -> File(file)
        // A relative path lands in the app's files directory.
        else -> File(applicationContext.filesDir, file)
      }
    val headers = JSONObject(inputData.getString("headers") ?: "{}")
    val url = checkNotNull(inputData.getString("url"))
    if (kind != "upload") {
      val names = headers.keys().asSequence().toList()
      // A stopped run never replaces the destination, which its replacement may be writing.
      return ResumableDownload(url, target, names.associateWith { headers.getString(it) }, isStopped = { isStopped }).run()
    }
    val connection = URL(url).openConnection() as HttpURLConnection
    try {
      for (name in headers.keys()) connection.setRequestProperty(name, headers.getString(name))
      connection.requestMethod = inputData.getString("method") ?: "POST"
      connection.doOutput = true
      connection.setFixedLengthStreamingMode(target.length())
      target.inputStream().use { input -> connection.outputStream.use { input.copyTo(it) } }
      return connection.responseCode
    } finally {
      connection.disconnect()
    }
  }

  override suspend fun getForegroundInfo() = backgroundForegroundInfo(applicationContext, id.hashCode())

  companion object {
    /** Attempts of a download that keeps getting cut short before it reports failure. */
    const val MAX_ATTEMPTS = 8

    fun workName(id: String) = "flyck.transfer.$id"
  }
}

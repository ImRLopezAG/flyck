package com.margelo.nitro.flyck_updates

import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.util.Base64
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.security.MessageDigest

/** The binary's update settings, which `flyck setup` writes into AndroidManifest.xml meta-data from app.json. */
internal class UpdatesConfig(val runtimeVersion: String, val url: String?, val publicKey: ByteArray?, val schemaVersion: String?) {
  companion object {
    @Volatile private var loaded: UpdatesConfig? = null

    fun get(context: Context): UpdatesConfig = loaded ?: synchronized(this) {
      loaded ?: read(context.applicationContext).also { loaded = it }
    }

    private fun read(context: Context): UpdatesConfig {
      val pm = context.packageManager
      val info =
        if (Build.VERSION.SDK_INT >= 33) {
          pm.getApplicationInfo(context.packageName, PackageManager.ApplicationInfoFlags.of(PackageManager.GET_META_DATA.toLong()))
        } else {
          @Suppress("DEPRECATION") pm.getApplicationInfo(context.packageName, PackageManager.GET_META_DATA)
        }
      val meta = info.metaData
      val versionName =
        if (Build.VERSION.SDK_INT >= 33) pm.getPackageInfo(context.packageName, PackageManager.PackageInfoFlags.of(0)).versionName
        else @Suppress("DEPRECATION") pm.getPackageInfo(context.packageName, 0).versionName
      val runtime = meta?.getString("dev.flyck.updates.RUNTIME_VERSION")?.takeIf { it.isNotEmpty() } ?: versionName ?: "1"
      val url = meta?.getString("dev.flyck.updates.URL")?.takeIf { it.isNotEmpty() }
      val key = meta?.getString("dev.flyck.updates.PUBLIC_KEY")?.takeIf { it.isNotEmpty() }?.let { Base64.decode(it, Base64.DEFAULT) }
      return UpdatesConfig(runtime, url, key, meta?.getString("dev.flyck.updates.SCHEMA_VERSION")?.removePrefix("schema-"))
    }
  }
}

internal class LaunchChoice(val updateId: String?, val path: String?, val rolledBackFrom: String?)

/**
 * Downloaded updates and the state machine that picks one at launch, the same as the iOS store:
 * `pending` runs next and stays `launching` until it marks itself healthy; a launch that finds an
 * update still `launching` from an earlier process rolls it back for good.
 */
internal class UpdatesStore(val root: File, val runtimeVersion: String, val schemaVersion: String? = null) {
  companion object {
    @Volatile private var shared: UpdatesStore? = null

    fun get(context: Context): UpdatesStore = shared ?: synchronized(this) {
      shared ?: UpdatesStore(
        File(context.applicationContext.filesDir, "flyck-updates"),
        UpdatesConfig.get(context).runtimeVersion,
        UpdatesConfig.get(context).schemaVersion,
      ).also { shared = it }
    }

    fun sha256Base64Url(bytes: ByteArray): String =
      Base64.encodeToString(MessageDigest.getInstance("SHA-256").digest(bytes), Base64.URL_SAFE or Base64.NO_PADDING or Base64.NO_WRAP)

    fun sha256Base64Url(file: File): String? {
      if (!file.isFile) return null
      val digest = MessageDigest.getInstance("SHA-256")
      file.inputStream().use { input ->
        val buffer = ByteArray(64 * 1024)
        while (true) {
          val read = input.read(buffer)
          if (read < 0) break
          digest.update(buffer, 0, read)
        }
      }
      return Base64.encodeToString(digest.digest(), Base64.URL_SAFE or Base64.NO_PADDING or Base64.NO_WRAP)
    }
  }

  class Stored(val hash: String, val createdAt: String, val schemaVersion: String?)

  class State(var runtimeVersion: String) {
    var current: String? = null
    var pending: String? = null
    var launching: String? = null
    var consecutiveFailures = 0
    val safeMode get() = consecutiveFailures >= 2
    val failed = mutableListOf<String>()
    val updates = mutableMapOf<String, Stored>()

    fun toJson(): JSONObject = JSONObject().apply {
      put("runtimeVersion", runtimeVersion)
      current?.let { put("current", it) }
      pending?.let { put("pending", it) }
      launching?.let { put("launching", it) }
      put("consecutiveFailures", consecutiveFailures)
      put("failed", JSONArray(failed))
      put("updates", JSONObject().apply {
        for ((id, stored) in updates) put(id, JSONObject().put("hash", stored.hash).put("createdAt", stored.createdAt).put("schemaVersion", stored.schemaVersion))
      })
    }
  }

  /** The update this process launched, if any. */
  @Volatile var launched: String? = null
    private set
  @Volatile var rolledBackFrom: String? = null
    private set

  private val stateFile get() = File(root, "state.json")
  fun bundleFile(id: String) = File(File(root, id), "bundle.hbc")

  @Synchronized
  fun <T> withState(body: (State) -> T): T {
    val state = load()
    val result = body(state)
    save(state)
    return result
  }

  private fun load(): State {
    val fresh = State(runtimeVersion)
    val json = runCatching { JSONObject(stateFile.readText()) }.getOrNull() ?: return fresh
    if (json.optString("runtimeVersion") != runtimeVersion) {
      // A new binary with another runtime version can run none of the old downloads.
      root.listFiles()?.forEach { it.deleteRecursively() }
      return fresh
    }
    val state = State(runtimeVersion)
    state.consecutiveFailures = json.optInt("consecutiveFailures")
    state.current = json.optString("current").ifEmpty { null }
    state.pending = json.optString("pending").ifEmpty { null }
    state.launching = json.optString("launching").ifEmpty { null }
    json.optJSONArray("failed")?.let { for (i in 0 until it.length()) state.failed.add(it.getString(i)) }
    json.optJSONObject("updates")?.let { updates ->
      for (id in updates.keys()) {
        val entry = updates.getJSONObject(id)
        state.updates[id] = Stored(entry.getString("hash"), entry.optString("createdAt"), entry.opt("schemaVersion") as? String)
      }
    }
    return state
  }

  private fun save(state: State) {
    root.mkdirs()
    val temp = File(root, "state.json.tmp")
    temp.writeText(state.toJson().toString())
    if (!temp.renameTo(stateFile)) throw java.io.IOException("Could not save update state")
  }

  /** Picks the bundle a launch or reload runs; `freshProcess` treats the call as a cold launch. */
  @Synchronized
  fun chooseLaunch(freshProcess: Boolean = false): LaunchChoice = try {
    selectLaunch(freshProcess)
  } catch (_: java.io.IOException) {
    // A download cannot run without a durable launch marker.
    launched = null
    LaunchChoice(null, null, null)
  }

  private fun selectLaunch(freshProcess: Boolean): LaunchChoice = withState { state ->
    if (freshProcess) launched = null
    var rolledBack: String? = null
    state.launching?.let { unhealthy ->
      if (unhealthy == launched) {
        // The running update reloaded itself before marking itself healthy: no crash.
        state.launching = null
        if (state.pending == null) state.pending = unhealthy
      } else {
        state.consecutiveFailures++
        fail(unhealthy, state)
        rolledBack = unhealthy
      }
    }
    var chosen: String? = null
    for (candidate in listOfNotNull(state.pending, state.current)) {
      if (state.safeMode) break
      val stored = state.updates[candidate]
      if (stored == null || stored.schemaVersion != schemaVersion || sha256Base64Url(bundleFile(candidate)) != stored.hash) {
        fail(candidate, state)
        continue
      }
      state.launching = candidate
      chosen = candidate
      break
    }
    launched = chosen
    rolledBackFrom = rolledBack
    LaunchChoice(chosen, chosen?.let { bundleFile(it).absolutePath }, rolledBack)
  }

  fun launchFailed(id: String) {
    withState { state ->
      if (launched != id) return@withState
      state.consecutiveFailures++
      fail(id, state)
      launched = null
      rolledBackFrom = id
    }
  }

  private fun fail(id: String, state: State) {
    if (id !in state.failed) state.failed.add(id)
    if (state.pending == id) state.pending = null
    if (state.current == id) state.current = null
    if (state.launching == id) state.launching = null
    state.updates.remove(id)
    File(root, id).deleteRecursively()
  }

  fun markHealthy() = withState { state ->
    if (launched != state.launching) return@withState
    state.consecutiveFailures = 0
    val id = state.launching ?: return@withState
    val previous = state.current
    state.current = id
    state.launching = null
    if (state.pending == id) state.pending = null
    if (previous != null && previous != id) {
      state.updates.remove(previous)
      File(root, previous).deleteRecursively()
    }
  }

  fun stage(schemaVersion: String?, id: String, bytes: ByteArray, hash: String, createdAt: String) = withState { state ->
    check(schemaVersion == this.schemaVersion && !state.safeMode && id !in state.failed) { "Update no longer eligible" }
    val folder = File(root, id)
    folder.mkdirs()
    val temp = File(folder, "bundle.hbc.tmp")
    temp.writeBytes(bytes)
    if (!temp.renameTo(bundleFile(id))) throw IllegalStateException("Could not save the update's bundle.")
    val old = state.pending
    if (old != null && old != id && old != state.current && old != state.launching) {
      state.updates.remove(old)
      File(root, old).deleteRecursively()
    }
    state.updates[id] = Stored(hash, createdAt, schemaVersion)
    state.pending = id
  }

  @Synchronized
  fun clear() {
    root.listFiles()?.forEach { it.deleteRecursively() }
    save(State(runtimeVersion))
    launched = null
  }

  @Synchronized
  fun snapshot(): State = load()
}

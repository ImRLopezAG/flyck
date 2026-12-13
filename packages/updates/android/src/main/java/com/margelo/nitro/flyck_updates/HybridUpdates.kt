package com.margelo.nitro.flyck_updates

import com.margelo.nitro.core.Promise
import com.margelo.nitro.renderer.AndroidHost

/**
 * `Updates` for JavaScript: checks, downloads and the healthy mark. Picking the bundle at launch
 * is `UpdatesActivityListener`'s job.
 */
class HybridUpdates : HybridUpdatesSpec() {
  private val context get() = AndroidHost.context.applicationContext
  private val config get() = UpdatesConfig.get(context)
  private val store get() = UpdatesStore.get(context)

  override val runtimeVersion: String get() = config.runtimeVersion
  override val configuredUrl: String? get() = config.url
  override val requiresSignature: Boolean get() = config.publicKey != null

  override fun current(): NativeCurrentUpdate {
    val state = store.snapshot()
    val id = store.launched
    return NativeCurrentUpdate(
      updateId = id,
      isEmbedded = id == null,
      createdAt = id?.let { state.updates[it]?.createdAt },
      runtimeVersion = config.runtimeVersion,
      isPendingHealthCheck = id != null && state.launching == id,
      isSafeMode = state.safeMode,
      rolledBackFrom = store.rolledBackFrom,
      pendingUpdateId = state.pending,
    )
  }

  private fun checkNow(url: String, headers: Map<String, String>): Pair<NativeCheckResult, VerifiedManifest?> {
    if (!url.startsWith("https://") && !url.startsWith("http://")) throw UpdatesException("The manifest URL $url is not an http(s) URL.")
    val manifest = UpdatesClient(config).fetchManifest(url, headers)
      ?: return NativeCheckResult(isAvailable = false, reason = "noUpdate", manifest = null) to null
    val native = NativeManifest(
      id = manifest.id,
      runtimeVersion = manifest.runtimeVersion,
      createdAt = manifest.createdAt,
      launchAssetHash = manifest.launchAssetHash,
      launchAssetUrl = manifest.launchAssetUrl,
      metadataJson = manifest.metadataJson,
    )
    val state = store.snapshot()
    val reason = when {
      manifest.runtimeVersion != config.runtimeVersion -> "runtimeMismatch"
      manifest.schemaVersion != store.schemaVersion -> "schemaMismatch"
      state.safeMode -> "safeMode"
      manifest.id in state.failed -> "failedBefore"
      manifest.id == store.launched || manifest.id == state.pending || manifest.id == state.current -> "sameUpdate"
      else -> null
    }
    return NativeCheckResult(isAvailable = reason == null, reason = reason, manifest = native) to manifest
  }

  override fun check(url: String, headers: Map<String, String>): Promise<NativeCheckResult> =
    Promise.async { checkNow(url, headers).first }

  override fun fetch(url: String, headers: Map<String, String>): Promise<NativeCheckResult> = Promise.async {
    val (result, manifest) = checkNow(url, headers)
    if (result.isAvailable && manifest != null) {
      val bytes = UpdatesClient(config).download(manifest, headers)
      store.stage(manifest.schemaVersion, manifest.id, bytes, manifest.launchAssetHash, manifest.createdAt)
    }
    result
  }

  override fun markHealthy() = store.markHealthy()

  override fun clear() = store.clear()

  override fun simulateLaunch(): NativeLaunchChoice {
    val choice = store.chooseLaunch(freshProcess = true)
    return NativeLaunchChoice(updateId = choice.updateId, path = choice.path, rolledBackFrom = choice.rolledBackFrom)
  }

  companion object : HybridUpdatesSpec.Companion {
    override fun constructor() = HybridUpdates()
  }
}

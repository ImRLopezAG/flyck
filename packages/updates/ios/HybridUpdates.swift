internal import Foundation
internal import NitroModules

/// `Updates` for JavaScript: checks, downloads and the healthy mark. Picking the bundle at launch
/// is `UpdatesAppDelegateSubscriber`'s job.
final class HybridUpdates: HybridUpdatesSpec {
  private let store = UpdatesStore.shared
  private let config = UpdatesConfig.main

  var runtimeVersion: String { config.runtimeVersion }
  var configuredUrl: String? { config.url }
  var requiresSignature: Bool { config.publicKey != nil }

  func current() throws -> NativeCurrentUpdate {
    let state = store.snapshot()
    let id = store.launched
    return NativeCurrentUpdate(
      updateId: id,
      isEmbedded: id == nil,
      createdAt: id.flatMap { state.updates[$0]?.createdAt },
      runtimeVersion: config.runtimeVersion,
      isPendingHealthCheck: id != nil && state.launching == id,
      isSafeMode: state.safeMode,
      rolledBackFrom: store.rolledBackFrom,
      pendingUpdateId: state.pending
    )
  }

  func check(url: String, headers: Dictionary<String, String>) throws -> any Promise<NativeCheckResult> {
    .async { [store, config] in
      try await Self.check(url: url, headers: headers, store: store, config: config).0
    }
  }

  func fetch(url: String, headers: Dictionary<String, String>) throws -> any Promise<NativeCheckResult> {
    .async { [store, config] in
      let (result, manifest) = try await Self.check(url: url, headers: headers, store: store, config: config)
      guard result.isAvailable, let manifest else { return result }
      let client = UpdatesClient(config: config)
      let data = try await client.download(manifest, headers: headers)
      try store.stage(schemaVersion: manifest.schemaVersion, id: manifest.id, data: data, hash: manifest.launchAssetHash, createdAt: manifest.createdAt)
      return result
    }
  }

  private static func check(
    url: String, headers: [String: String], store: UpdatesStore, config: UpdatesConfig
  ) async throws -> (NativeCheckResult, VerifiedManifest?) {
    guard let manifestURL = URL(string: url), manifestURL.scheme == "https" || manifestURL.scheme == "http" else {
      throw UpdatesError(message: "The manifest URL \(url) is not an http(s) URL.")
    }
    let response = try await UpdatesClient(config: config).fetchManifest(from: manifestURL, headers: headers)
    guard case .manifest(let manifest) = response else {
      return (NativeCheckResult(isAvailable: false, reason: "noUpdate", manifest: nil), nil)
    }
    let native = NativeManifest(
      id: manifest.id,
      runtimeVersion: manifest.runtimeVersion,
      createdAt: manifest.createdAt,
      launchAssetHash: manifest.launchAssetHash,
      launchAssetUrl: manifest.launchAssetURL.absoluteString,
      metadataJson: manifest.metadataJSON
    )
    let state = store.snapshot()
    let reason: String? =
      if manifest.runtimeVersion != config.runtimeVersion { "runtimeMismatch" }
      else if manifest.schemaVersion != store.schemaVersion { "schemaMismatch" }
      else if state.safeMode { "safeMode" }
      else if state.failed.contains(manifest.id) { "failedBefore" }
      else if manifest.id == store.launched || manifest.id == state.pending || manifest.id == state.current { "sameUpdate" }
      else { nil }
    return (NativeCheckResult(isAvailable: reason == nil, reason: reason, manifest: native), manifest)
  }

  func markHealthy() throws {
    try store.markHealthy()
  }

  func clear() throws {
    try store.clear()
  }

  func simulateLaunch() throws -> NativeLaunchChoice {
    let choice = store.chooseLaunch(freshProcess: true)
    return NativeLaunchChoice(updateId: choice.updateId, path: choice.path?.path, rolledBackFrom: choice.rolledBackFrom)
  }
}

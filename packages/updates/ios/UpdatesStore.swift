internal import CryptoKit
internal import Foundation

/// The binary's update settings, which `flyck setup` writes into Info.plist from app.json.
struct UpdatesConfig {
  let runtimeVersion: String
  let url: String?
  let publicKey: Data?

  static let main: UpdatesConfig = {
    let info = Bundle.main.infoDictionary ?? [:]
    let version =
      (info["FlyckUpdatesRuntimeVersion"] as? String).flatMap { $0.isEmpty ? nil : $0 }
      ?? (info["CFBundleShortVersionString"] as? String) ?? "1"
    let url = (info["FlyckUpdatesURL"] as? String).flatMap { $0.isEmpty ? nil : $0 }
    let key = (info["FlyckUpdatesPublicKey"] as? String).flatMap { Data(base64Encoded: $0) }
    return UpdatesConfig(runtimeVersion: version, url: url, publicKey: key)
  }()
}

/// One downloaded update on disk.
struct StoredUpdate: Codable {
  var schemaVersion: String?
  var hash: String
  var createdAt: String
}

/// What the store remembers between launches.
struct UpdatesState: Codable {
  var runtimeVersion: String
  /// The update that last marked itself healthy; launches keep it.
  var current: String?
  /// A downloaded update that has not run yet.
  var pending: String?
  /// An update that started and has not marked itself healthy. A launch that finds it set rolls it back.
  var launching: String?
  var consecutiveFailures: Int?
  var safeMode: Bool { (consecutiveFailures ?? 0) >= 2 }
  var failed: [String] = []
  var updates: [String: StoredUpdate] = [:]
}

/// The launch choice and the rollback that came with it.
struct LaunchChoice {
  var updateId: String?
  var path: URL?
  var rolledBackFrom: String?
}

/// Downloaded updates and the state machine that picks one at launch. Every method locks, so the
/// launch hook, JavaScript calls and download completions can use it from any thread.
final class UpdatesStore: @unchecked Sendable {
  static let shared = UpdatesStore(
    root: FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
      .appendingPathComponent("FlyckUpdates", isDirectory: true),
    runtimeVersion: UpdatesConfig.main.runtimeVersion,
    schemaVersion: Bundle.main.object(forInfoDictionaryKey: "FlyckUpdatesSchemaVersion") as? String
  )

  let schemaVersion: String?
  let root: URL
  let runtimeVersion: String
  private let lock = NSRecursiveLock()
  /// The update this process launched, if any.
  private(set) var launched: String?
  private(set) var rolledBackFrom: String?

  init(root: URL, runtimeVersion: String, schemaVersion: String? = nil) {
    self.schemaVersion = schemaVersion
    self.root = root
    self.runtimeVersion = runtimeVersion
  }

  private var stateURL: URL { root.appendingPathComponent("state.json") }
  func bundleURL(_ id: String) -> URL {
    root.appendingPathComponent(id, isDirectory: true).appendingPathComponent("bundle.hbc")
  }

  func withState<T>(_ body: (inout UpdatesState) throws -> T) throws -> T {
    lock.lock()
    defer { lock.unlock() }
    var state = load()
    let result = try body(&state)
    try save(state)
    return result
  }

  private func load() -> UpdatesState {
    let fresh = UpdatesState(runtimeVersion: runtimeVersion)
    guard let data = try? Data(contentsOf: stateURL),
      let state = try? JSONDecoder().decode(UpdatesState.self, from: data)
    else { return fresh }
    // A new binary with another runtime version can run none of the old downloads.
    if state.runtimeVersion != runtimeVersion {
      removeDownloads(except: [])
      return fresh
    }
    return state
  }

  private func save(_ state: UpdatesState) throws {
    try FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
    try JSONEncoder().encode(state).write(to: stateURL, options: .atomic)
  }

  /// Picks the bundle a launch or reload runs. An update that started last time and never marked
  /// itself healthy crashed or hung, so it is rolled back and never picked again.
  /// `freshProcess` treats the call as a cold launch, as `simulateLaunch` does for tests.
  func chooseLaunch(freshProcess: Bool = false) -> LaunchChoice {
    lock.lock()
    defer { lock.unlock() }
    do {
      return try selectLaunch(freshProcess: freshProcess)
    } catch {
      // A download cannot run without a durable launch marker.
      launched = nil
      return LaunchChoice()
    }
  }

  private func selectLaunch(freshProcess: Bool) throws -> LaunchChoice {
    try withState { state in
      if freshProcess { launched = nil }
      var choice = LaunchChoice()
      if let unhealthy = state.launching {
        if unhealthy == launched {
          // The running update reloaded itself before marking itself healthy: no crash, so it
          // runs again, unconfirmed, unless a newer download replaces it.
          state.launching = nil
          if state.pending == nil { state.pending = unhealthy }
        } else {
          state.consecutiveFailures = (state.consecutiveFailures ?? 0) + 1
          fail(unhealthy, in: &state)
          choice.rolledBackFrom = unhealthy
        }
      }
      for candidate in [state.pending, state.current].compactMap({ $0 }) {
        if state.safeMode { break }
        guard let stored = state.updates[candidate], stored.schemaVersion == schemaVersion, verifyAtRest(candidate, hash: stored.hash) else {
          fail(candidate, in: &state)
          continue
        }
        state.launching = candidate
        choice.updateId = candidate
        choice.path = bundleURL(candidate)
        break
      }
      launched = choice.updateId
      rolledBackFrom = choice.rolledBackFrom
      return choice
    }
  }

  /// The running bundle threw before it could mark itself healthy.
  func launchFailed(_ id: String) {
    try? withState { state in
      guard launched == id else { return }
      state.consecutiveFailures = (state.consecutiveFailures ?? 0) + 1
      fail(id, in: &state)
      launched = nil
      rolledBackFrom = id
    }
  }

  private func fail(_ id: String, in state: inout UpdatesState) {
    if !state.failed.contains(id) { state.failed.append(id) }
    if state.pending == id { state.pending = nil }
    if state.current == id { state.current = nil }
    if state.launching == id { state.launching = nil }
    state.updates[id] = nil
    try? FileManager.default.removeItem(at: root.appendingPathComponent(id, isDirectory: true))
  }

  /// Hashing at launch catches a bundle changed or truncated on disk since its download.
  private func verifyAtRest(_ id: String, hash: String) -> Bool {
    guard let data = try? Data(contentsOf: bundleURL(id), options: .mappedIfSafe) else { return false }
    return UpdatesCrypto.sha256Base64URL(data) == hash
  }

  func markHealthy() throws {
    try withState { state in
      guard launched == state.launching else { return }
      state.consecutiveFailures = 0
      guard let id = state.launching else { return }
      let previous = state.current
      state.current = id
      state.launching = nil
      if state.pending == id { state.pending = nil }
      if let previous, previous != id {
        state.updates[previous] = nil
        try? FileManager.default.removeItem(at: root.appendingPathComponent(previous, isDirectory: true))
      }
    }
  }

  /// Saves a verified download as the update the next launch runs.
  func stage(schemaVersion: String?, id: String, data: Data, hash: String, createdAt: String) throws {
    try withState { state in
      guard schemaVersion == self.schemaVersion, !state.safeMode, !state.failed.contains(id) else {
        throw UpdatesError(message: "Update no longer eligible")
      }
      let folder = root.appendingPathComponent(id, isDirectory: true)
      try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
      try data.write(to: bundleURL(id), options: .atomic)
      if let old = state.pending, old != id, old != state.current, old != state.launching {
        state.updates[old] = nil
        try? FileManager.default.removeItem(at: root.appendingPathComponent(old, isDirectory: true))
      }
      state.updates[id] = StoredUpdate(schemaVersion: schemaVersion, hash: hash, createdAt: createdAt)
      state.pending = id
    }
  }

  func clear() throws {
    lock.lock()
    defer { lock.unlock() }
    removeDownloads(except: [])
    try save(UpdatesState(runtimeVersion: runtimeVersion))
    launched = nil
  }

  func snapshot() -> UpdatesState {
    lock.lock()
    defer { lock.unlock() }
    return load()
  }

  private func removeDownloads(except keep: Set<String>) {
    let entries = (try? FileManager.default.contentsOfDirectory(at: root, includingPropertiesForKeys: nil)) ?? []
    for entry in entries where !keep.contains(entry.lastPathComponent) {
      try? FileManager.default.removeItem(at: entry)
    }
  }
}

enum UpdatesCrypto {
  static func sha256Base64URL(_ data: Data) -> String {
    base64URL(Data(SHA256.hash(data: data)))
  }

  static func base64URL(_ data: Data) -> String {
    data.base64EncodedString()
      .replacingOccurrences(of: "+", with: "-")
      .replacingOccurrences(of: "/", with: "_")
      .replacingOccurrences(of: "=", with: "")
  }

  /// Checks an ed25519 signature over the exact manifest bytes.
  static func verify(signature: Data, message: Data, publicKey: Data) -> Bool {
    guard let key = try? Curve25519.Signing.PublicKey(rawRepresentation: publicKey) else { return false }
    return key.isValidSignature(signature, for: message)
  }

  /// The signature in a `sig="…", keyid="…", alg="ed25519"` header, or a bare base64 value.
  static func parseSignature(_ header: String) -> Data? {
    let trimmed = header.trimmingCharacters(in: .whitespacesAndNewlines)
    var fields: [String: String] = [:]
    for part in trimmed.split(separator: ",") {
      let pair = part.split(separator: "=", maxSplits: 1).map { $0.trimmingCharacters(in: .whitespaces) }
      if pair.count == 2 { fields[pair[0]] = pair[1].trimmingCharacters(in: CharacterSet(charactersIn: "\"")) }
    }
    if let alg = fields["alg"], alg != "ed25519" { return nil }
    return Data(base64Encoded: fields["sig"] ?? trimmed)
  }
}

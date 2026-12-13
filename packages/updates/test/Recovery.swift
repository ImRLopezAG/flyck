internal import Foundation

// swiftc ios/Updates{Store,Client}.swift test/Recovery.swift -o /tmp/recovery && /tmp/recovery
@main
struct Recovery {
  static func main() throws {
    let root = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    defer { try? FileManager.default.removeItem(at: root) }
    func open(_ schema: String = "v1") -> UpdatesStore {
      UpdatesStore(root: root, runtimeVersion: "1", schemaVersion: schema)
    }
    func stage(_ store: UpdatesStore, _ id: String) throws {
      let bytes = Data(id.utf8)
      try store.stage(schemaVersion: "v1", id: id, data: bytes, hash: UpdatesCrypto.sha256Base64URL(bytes), createdAt: "")
    }
    let first = open()
    try stage(first, "current")
    precondition(first.chooseLaunch().updateId == "current")
    try first.markHealthy()
    try stage(first, "bad")
    precondition(first.chooseLaunch().updateId == "bad")
    precondition(first.chooseLaunch().updateId == "bad")
    let second = open()
    precondition(second.chooseLaunch().updateId == "current")
    try stage(second, "waiting")
    let third = open()
    precondition(third.chooseLaunch().path == nil && third.snapshot().safeMode)
    let fourth = open()
    precondition(fourth.chooseLaunch().path == nil && fourth.snapshot().pending == "waiting")
    try fourth.markHealthy()
    precondition(fourth.chooseLaunch().updateId == "waiting")
    let other = open("v2")
    do {
      try stage(other, "wrong")
      fatalError("staged incompatible schema")
    } catch is UpdatesError {}
    try fourth.markHealthy()
    precondition(other.chooseLaunch().path == nil)
    precondition(other.snapshot().current == nil)
  }
}

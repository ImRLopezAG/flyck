internal import Foundation

@main
struct Recovery {
  static func main() throws {
    let files = FileManager.default
    let root = files.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    try files.createDirectory(at: root, withIntermediateDirectories: true)
    defer { try? files.removeItem(at: root) }
    let destination = root.appendingPathComponent("download")
    let chunk = root.appendingPathComponent("chunk")
    let url = "https://example.org/file"
    let tag = "\"v1\""
    try Data("old".utf8).write(to: destination)
    try Data("abc".utf8).write(to: chunk)
    let first = PartialDownload(destination: destination)
    let saved = try first.append(chunk, at: 0, url: url, etag: tag, total: 6)
    precondition(saved.length == 3)

    // Process loss after writing bytes but before committing the next checkpoint.
    try Data("abcgarbage".utf8).write(to: first.part)
    let resumed = PartialDownload(destination: destination)
    precondition(resumed.checkpoint(for: url) == saved)
    let untouched = try Data(contentsOf: destination)
    precondition(untouched == Data("old".utf8))
    func judge(_ checkpoint: DownloadCheckpoint) -> ChunkVerdict {
      DownloadRanges.judge(
        status: 206, contentRange: "bytes 3-5/6", etag: tag, contentLength: 3,
        received: 3, offset: saved.length, checkpoint: checkpoint)
    }
    guard case let .append(etag, total, _) = judge(saved) else { fatalError("resume rejected") }
    try Data("def".utf8).write(to: chunk)
    let complete = try resumed.append(chunk, at: saved.length, url: url, etag: etag, total: total)
    let reopened = PartialDownload(destination: destination)
    precondition(reopened.checkpoint(for: url) == complete && complete.length == 6)
    guard case .restart = judge(complete) else { fatalError("accepted stale range") }
    try reopened.place(reopened.part)
    reopened.discard()
    let bytes = try Data(contentsOf: destination)
    precondition(bytes == Data("abcdef".utf8))
    precondition(!files.fileExists(atPath: reopened.meta.path))
  }
}

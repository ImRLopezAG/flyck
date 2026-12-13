internal import Foundation

/// What a partial download holds: the first `length` bytes, flushed to disk, of the `total`-byte
/// entity the strong validator `etag` names at `url`. Same format as Android's.
struct DownloadCheckpoint: Codable, Equatable {
  let url: String
  let etag: String
  let total: Int64
  let length: Int64

  var isValid: Bool {
    total > 0 && length >= 0 && length <= total && DownloadRanges.strongValidator(etag) == etag
  }
}

/// What to do with a downloaded chunk, decided before any of its bytes touch the partial file.
enum ChunkVerdict: Equatable {
  /// Append the chunk: it is bytes `offset...end` of the `total`-byte entity `etag` names.
  case append(etag: String, total: Int64, end: Int64)
  /// The body is the whole entity, of the expected length: it becomes the file as is.
  case whole
  /// The server answered a range of an entity it cannot name strongly; ask for the whole entity.
  case needWhole(String)
  /// The bytes are of a different entity or range than asked: discard the partial and start over.
  case restart(String)
  /// An HTTP error; the partial file is kept for a later attempt.
  case httpError(Int)
}

enum DownloadRanges {
  /// The ETag when it is a strong validator: weak ones (`W/`) may name different bytes.
  static func strongValidator(_ etag: String?) -> String? {
    guard let value = etag?.trimmingCharacters(in: .whitespaces), value.utf8.count >= 2,
      value.utf8.first == 34, value.utf8.last == 34,
      value.dropFirst().dropLast().unicodeScalars.allSatisfy({ $0.value == 33 || (35...126).contains($0.value) || (128...255).contains($0.value) })
    else {
      return nil
    }
    return value
  }

  /// `bytes start-end/total` as its three numbers, or nil when it is anything else.
  static func parseContentRange(_ value: String?) -> (start: Int64, end: Int64, total: Int64)? {
    guard let value = value?.trimmingCharacters(in: .whitespaces), value.hasPrefix("bytes ") else { return nil }
    let parts = value.dropFirst("bytes ".count).split(separator: "/", omittingEmptySubsequences: false)
    guard parts.count == 2, let total = Int64(parts[1]) else { return nil }
    let bounds = parts[0].split(separator: "-", omittingEmptySubsequences: false)
    guard bounds.count == 2, let start = Int64(bounds[0]), let end = Int64(bounds[1]) else { return nil }
    return (start, end, total)
  }

  /// Judges a chunk asked for from `offset` (with `checkpoint` when `offset > 0`), given what the
  /// response says and how many bytes actually arrived.
  static func judge(
    status: Int, contentRange: String?, etag: String?, contentLength: Int64, received: Int64, offset: Int64,
    checkpoint: DownloadCheckpoint?
  ) -> ChunkVerdict {
    if status == 206 {
      guard let range = parseContentRange(contentRange) else {
        return .restart("the Content-Range \"\(contentRange ?? "")\" is not a byte range")
      }
      if range.start != offset { return .restart("the range starts at \(range.start), not \(offset)") }
      if range.end < range.start || range.end >= range.total { return .restart("the range \(range.start)-\(range.end)/\(range.total) is malformed") }
      let expected = range.end - range.start + 1
      if received != expected { return .restart("\(received) bytes arrived for a \(expected)-byte range") }
      if contentLength >= 0 && contentLength != expected { return .restart("Content-Length \(contentLength) does not match the range") }
      let validator = strongValidator(etag)
      if let checkpoint, offset > 0 {
        if checkpoint.length != offset { return .restart("the checkpoint moved") }
        guard let validator else { return .restart("the response has no strong ETag") }
        if validator != checkpoint.etag { return .restart("the ETag changed from \(checkpoint.etag) to \(validator)") }
        if range.total != checkpoint.total { return .restart("the length changed from \(checkpoint.total) to \(range.total)") }
        return .append(etag: validator, total: range.total, end: range.end)
      }
      if offset > 0 { return .restart("a range arrived for a download with no checkpoint") }
      guard let validator else {
        // Without a strong validator, later ranges could be of another version.
        return range.end == range.total - 1 ? .whole : .needWhole("the server has no strong ETag")
      }
      return .append(etag: validator, total: range.total, end: range.end)
    }
    if status == 200 {
      if contentLength >= 0 && received != contentLength {
        return .restart("\(received) of \(contentLength) bytes arrived")
      }
      return .whole
    }
    if status == 416 { return .needWhole("the server refused the range") }
    return .httpError(status)
  }
}

/// The partial file and checkpoint beside a download's destination.
struct PartialDownload {
  let destination: URL

  var part: URL { URL(fileURLWithPath: destination.path + ".flyck-part") }
  var meta: URL { URL(fileURLWithPath: destination.path + ".flyck-part.json") }

  /// The checkpoint, when it is for `url` and the partial file holds at least its bytes.
  func checkpoint(for url: String) -> DownloadCheckpoint? {
    guard let data = try? Data(contentsOf: meta),
      let saved = try? JSONDecoder().decode(DownloadCheckpoint.self, from: data),
      saved.isValid, saved.url == url,
      let size = (try? FileManager.default.attributesOfItem(atPath: part.path)[.size] as? NSNumber)?.int64Value,
      size >= saved.length
    else {
      discard()
      return nil
    }
    return saved
  }

  /// Appends a verified chunk at `offset`, dropping any unverified bytes past it, flushes, then
  /// records the new checkpoint atomically.
  func append(_ chunk: URL, at offset: Int64, url: String, etag: String, total: Int64) throws -> DownloadCheckpoint {
    let manager = FileManager.default
    try manager.createDirectory(at: destination.deletingLastPathComponent(), withIntermediateDirectories: true)
    if offset == 0 {
      try? manager.removeItem(at: part)
      try manager.moveItem(at: chunk, to: part)
      let moved = try FileHandle(forWritingTo: part)
      try moved.synchronize()
      try moved.close()
    } else {
      let output = try FileHandle(forWritingTo: part)
      defer { try? output.close() }
      try output.truncate(atOffset: UInt64(offset))
      try output.seekToEnd()
      let input = try FileHandle(forReadingFrom: chunk)
      defer { try? input.close() }
      while let data = try input.read(upToCount: 1 << 20), !data.isEmpty {
        try output.write(contentsOf: data)
      }
      try output.synchronize()
    }
    let size = (try manager.attributesOfItem(atPath: part.path)[.size] as? NSNumber)?.int64Value ?? -1
    let checkpoint = DownloadCheckpoint(url: url, etag: etag, total: total, length: size)
    try save(checkpoint)
    return checkpoint
  }

  func save(_ checkpoint: DownloadCheckpoint) throws {
    try JSONEncoder().encode(checkpoint).write(to: meta, options: .atomic)
  }

  /// Atomically replaces the destination with `file`, which is complete and verified.
  func place(_ file: URL) throws {
    let manager = FileManager.default
    try manager.createDirectory(at: destination.deletingLastPathComponent(), withIntermediateDirectories: true)
    if manager.fileExists(atPath: destination.path) {
      _ = try manager.replaceItemAt(destination, withItemAt: file)
    } else {
      try manager.moveItem(at: file, to: destination)
    }
  }

  func discard() {
    try? FileManager.default.removeItem(at: part)
    try? FileManager.default.removeItem(at: meta)
  }
}

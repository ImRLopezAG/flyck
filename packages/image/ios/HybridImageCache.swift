internal import CryptoKit
internal import Foundation
internal import ImageIO
internal import NitroModules

/// The folder cached images live in, inside the app's caches directory, which the system may
/// empty when the device runs low on space.
private let folder: URL = {
  let caches = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
  return caches.appendingPathComponent("flyck-image", isDirectory: true)
}()

/// Downloads for the memory and none policies, which outlive no launch: the folder is emptied the
/// first time it is used in a launch, and `clear()` removes it with the rest.
private let temporaryFolder: URL = {
  let url = folder.appendingPathComponent("tmp", isDirectory: true)
  try? FileManager.default.removeItem(at: url)
  return url
}()

/// The cached file for a key: the SHA-256 of the key, so any URL or custom key maps to a safe name.
private func cachedURL(_ key: String) -> URL {
  let digest = SHA256.hash(data: Data(key.utf8)).map { String(format: "%02x", $0) }.joined()
  return folder.appendingPathComponent(digest)
}

/// The pixel size from an image file's header, without decoding it; 0 by 0 when unreadable.
private func describe(_ url: URL) -> CachedImageFile {
  var width = 0.0
  var height = 0.0
  if let source = CGImageSourceCreateWithURL(url as CFURL, nil),
    let properties = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any]
  {
    width = (properties[kCGImagePropertyPixelWidth] as? NSNumber)?.doubleValue ?? 0
    height = (properties[kCGImagePropertyPixelHeight] as? NSNumber)?.doubleValue ?? 0
    // Orientations 5 to 8 rotate by 90 degrees, so the displayed size swaps the sides.
    if let orientation = (properties[kCGImagePropertyOrientation] as? NSNumber)?.intValue, orientation >= 5 {
      swap(&width, &height)
    }
  }
  return CachedImageFile(path: url.path, width: width, height: height)
}

/// Downloads image URLs into the caches directory with `URLSession`, and reads them back.
final class HybridImageCache: HybridImageCacheSpec {
  func cacheBudgetMiB() throws -> Double {
    Double(ProcessInfo.processInfo.physicalMemory) / (48 * 1024 * 1024)
  }

  func fetch(url: String, headers: [String: String], key: String, persist: Bool) throws -> any Promise<CachedImageFile> {
    guard let remote = URL(string: url), remote.scheme == "http" || remote.scheme == "https" else {
      throw RuntimeError("\(url) is not an http(s) URL.")
    }
    return .async(.utility) {
      // First use of temporaryFolder removes files from the previous launch.
      let destination = persist ? cachedURL(key) : temporaryFolder.appendingPathComponent(UUID().uuidString)
      let manager = FileManager.default
      if persist, manager.fileExists(atPath: destination.path) { return describe(destination) }
      var request = URLRequest(url: remote)
      for (name, value) in headers { request.setValue(value, forHTTPHeaderField: name) }
      let (location, response) = try await URLSession.shared.download(for: request)
      let status = (response as? HTTPURLResponse)?.statusCode ?? 200
      guard (200..<300).contains(status) else {
        try? manager.removeItem(at: location)
        throw RuntimeError("http \(status): \(url) returned \(status).")
      }
      try manager.createDirectory(at: destination.deletingLastPathComponent(), withIntermediateDirectories: true)
      do {
        try manager.moveItem(at: location, to: destination)
      } catch {
        // Another request for the same key may have finished first; its file is just as good.
        try? manager.removeItem(at: location)
        guard manager.fileExists(atPath: destination.path) else { throw error }
      }
      return describe(destination)
    }
  }

  func probe(path: String) throws -> any Promise<CachedImageFile> {
    let url = URL(fileURLWithPath: path)
    return .async(.utility) {
      guard FileManager.default.fileExists(atPath: url.path) else { throw RuntimeError("\(path) does not exist.") }
      return describe(url)
    }
  }

  func read(path: String) throws -> any Promise<ArrayBuffer> {
    let url = URL(fileURLWithPath: path)
    return .async(.utility) { try ArrayBuffer.copy(data: try Data(contentsOf: url)) }
  }

  func cachedPath(key: String) throws -> String? {
    let url = cachedURL(key)
    return FileManager.default.fileExists(atPath: url.path) ? url.path : nil
  }

  func clear() throws -> any Promise<Void> {
    .async(.utility) {
      let manager = FileManager.default
      if manager.fileExists(atPath: folder.path) { try manager.removeItem(at: folder) }
    }
  }
}

internal import Foundation
internal import NitroModules

/// An error whose message starts with the code the JavaScript side reads.
private func failure(_ code: String, _ message: String) -> RuntimeError {
  RuntimeError("\(code): \(message)")
}

/// The file URL a `file://` string names, or a failure for anything else.
private func fileURL(_ uri: String) throws -> URL {
  guard let url = URL(string: uri), url.isFileURL else {
    throw failure("io", "\(uri) is not a file:// URL.")
  }
  return url.standardizedFileURL
}

/// The `file://` string of a directory URL, ending in a slash.
private func directoryString(_ url: URL) -> String {
  let string = url.absoluteString
  return string.hasSuffix("/") ? string : string + "/"
}

/// Turns a Foundation error into one with a code: a missing file, an existing destination or I/O.
private func coded(_ error: Error, _ uri: String) -> Error {
  if error is RuntimeError { return error }
  let nsError = error as NSError
  if nsError.domain == NSCocoaErrorDomain {
    switch nsError.code {
    case NSFileNoSuchFileError, NSFileReadNoSuchFileError:
      return failure("not-found", "\(uri) does not exist.")
    case NSFileWriteFileExistsError:
      return failure("exists", "\(uri) already exists.")
    default: break
    }
  }
  if nsError.domain == NSPOSIXErrorDomain, nsError.code == Int(ENOENT) {
    return failure("not-found", "\(uri) does not exist.")
  }
  return failure("io", "\(uri): \(error.localizedDescription)")
}

/// Runs file work, with errors carrying a code.
private func coding<T>(_ uri: String, _ body: () throws -> T) throws -> T {
  do { return try body() } catch { throw coded(error, uri) }
}

/// One download: a `URLSessionDownloadTask` whose progress and completion come to this delegate.
private final class Download: NSObject, URLSessionDownloadDelegate {
  let destination: URL
  let interval: TimeInterval
  let onProgress: (Double, Double) -> Void
  let promise: any Promise<NativeDownloadResult> = .pending()
  private let lock = NSLock()
  private var lastReport: TimeInterval = 0
  private var total: Int64 = -1
  private var finished = false
  private var cancelledFlag = false
  /// Set from the JavaScript thread and read on the session's delegate queue.
  var cancelled: Bool {
    get { lock.lock(); defer { lock.unlock() }; return cancelledFlag }
    set { lock.lock(); cancelledFlag = newValue; lock.unlock() }
  }
  var onDone: (() -> Void)?

  init(destination: URL, interval: TimeInterval, onProgress: @escaping (Double, Double) -> Void) {
    self.destination = destination
    self.interval = interval
    self.onProgress = onProgress
  }

  func urlSession(
    _ session: URLSession, downloadTask: URLSessionDownloadTask, didWriteData bytesWritten: Int64,
    totalBytesWritten: Int64, totalBytesExpectedToWrite: Int64
  ) {
    total = totalBytesExpectedToWrite > 0 ? totalBytesExpectedToWrite : -1
    let now = ProcessInfo.processInfo.systemUptime
    guard now - lastReport >= interval else { return }
    lastReport = now
    onProgress(Double(totalBytesWritten), Double(total))
  }

  func urlSession(_ session: URLSession, downloadTask: URLSessionDownloadTask, didFinishDownloadingTo location: URL) {
    // The temporary file is deleted when this method returns, so it is moved into place here.
    let status = (downloadTask.response as? HTTPURLResponse)?.statusCode ?? 200
    guard (200..<300).contains(status) else {
      finish(.failure(failure("http \(status)", "\(downloadTask.originalRequest?.url?.absoluteString ?? "the request") returned \(status).")))
      return
    }
    do {
      let manager = FileManager.default
      try manager.createDirectory(at: destination.deletingLastPathComponent(), withIntermediateDirectories: true)
      var isDirectory: ObjCBool = false
      if manager.fileExists(atPath: destination.path, isDirectory: &isDirectory) {
        if isDirectory.boolValue {
          finish(.failure(failure("is-a-directory", "\(destination.absoluteString) is a directory.")))
          return
        }
        // Replaces the old file in one step, so it stays until the new one is in place.
        _ = try manager.replaceItemAt(destination, withItemAt: location)
      } else {
        try manager.moveItem(at: location, to: destination)
      }
      let size = (try? manager.attributesOfItem(atPath: destination.path)[.size] as? NSNumber)?.doubleValue ?? 0
      onProgress(Double(size), total > 0 ? Double(total) : Double(size))
      finish(.success(NativeDownloadResult(status: Double(status), size: size)))
    } catch {
      finish(.failure(coded(error, destination.absoluteString)))
    }
  }

  func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
    session.finishTasksAndInvalidate()
    guard let error else { return }
    if cancelled || (error as NSError).code == NSURLErrorCancelled {
      finish(.failure(failure("cancelled", "The download was cancelled.")))
    } else {
      finish(.failure(failure("network", error.localizedDescription)))
    }
  }

  private func finish(_ result: Result<NativeDownloadResult, Error>) {
    lock.lock()
    let already = finished
    finished = true
    lock.unlock()
    guard !already else { return }
    switch result {
    case .success(let value): promise.resolve(result: value)
    case .failure(let error): promise.reject(error: error)
    }
    onDone?()
  }
}

/// Files in the app's sandbox with `FileManager`, and downloads with `URLSession`.
final class HybridFileSystem: HybridFileSystemSpec {
  private let lock = NSLock()
  private var downloads: [String: (URLSessionDownloadTask, Download)] = [:]

  var documentDirectory: String {
    directoryString(FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0])
  }

  var cacheDirectory: String {
    directoryString(FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0])
  }

  func readText(uri: String) throws -> any Promise<String> {
    let url = try fileURL(uri)
    return .async(.utility) {
      try coding(uri) {
        try Self.requireFile(url, uri)
        let data = try Data(contentsOf: url)
        guard let text = String(data: data, encoding: .utf8) else {
          throw failure("io", "\(uri) is not UTF-8 text.")
        }
        return text
      }
    }
  }

  func writeText(uri: String, text: String, append: Bool) throws -> any Promise<Void> {
    let url = try fileURL(uri)
    return .async(.utility) { try coding(uri) { try Self.write(Data(text.utf8), to: url, append: append) } }
  }

  func readBytes(uri: String) throws -> any Promise<ArrayBuffer> {
    let url = try fileURL(uri)
    return .async(.utility) {
      try coding(uri) {
        try Self.requireFile(url, uri)
        return try ArrayBuffer.copy(data: try Data(contentsOf: url))
      }
    }
  }

  func writeBytes(uri: String, data: ArrayBuffer, append: Bool) throws -> any Promise<Void> {
    let url = try fileURL(uri)
    // Copied now: the buffer belongs to JavaScript and may change after this call returns.
    let bytes = data.toData(copyIfNeeded: true)
    return .async(.utility) { try coding(uri) { try Self.write(bytes, to: url, append: append) } }
  }

  func remove(uri: String, recursive: Bool) throws -> any Promise<Void> {
    let url = try fileURL(uri)
    return .async(.utility) {
      try coding(uri) {
        let manager = FileManager.default
        var isDirectory: ObjCBool = false
        guard manager.fileExists(atPath: url.path, isDirectory: &isDirectory) else {
          throw failure("not-found", "\(uri) does not exist.")
        }
        if isDirectory.boolValue, !recursive, !(try manager.contentsOfDirectory(atPath: url.path)).isEmpty {
          throw failure("io", "\(uri) is a directory that is not empty; pass recursive to delete it.")
        }
        try manager.removeItem(at: url)
      }
    }
  }

  func list(uri: String) throws -> any Promise<[NativeFileEntry]> {
    let url = try fileURL(uri)
    return .async(.utility) {
      try coding(uri) {
        var isDirectory: ObjCBool = false
        guard FileManager.default.fileExists(atPath: url.path, isDirectory: &isDirectory) else {
          throw failure("not-found", "\(uri) does not exist.")
        }
        guard isDirectory.boolValue else { throw failure("not-a-directory", "\(uri) is a file.") }
        let keys: [URLResourceKey] = [.isDirectoryKey, .fileSizeKey, .contentModificationDateKey]
        let children = try FileManager.default.contentsOfDirectory(at: url, includingPropertiesForKeys: keys)
        return try children.map { child in
          let values = try child.resourceValues(forKeys: Set(keys))
          let directory = values.isDirectory ?? false
          return NativeFileEntry(
            name: child.lastPathComponent,
            uri: directory ? directoryString(child) : child.absoluteString,
            isDirectory: directory,
            size: directory ? 0 : Double(values.fileSize ?? 0),
            modifiedAt: (values.contentModificationDate?.timeIntervalSince1970 ?? 0) * 1000
          )
        }.sorted { $0.name < $1.name }
      }
    }
  }

  func info(uri: String) throws -> any Promise<NativeFileInfo> {
    let url = try fileURL(uri)
    return .async(.utility) {
      try coding(uri) {
        let manager = FileManager.default
        var isDirectory: ObjCBool = false
        guard manager.fileExists(atPath: url.path, isDirectory: &isDirectory) else {
          return NativeFileInfo(exists: false, isDirectory: false, size: 0, modifiedAt: 0)
        }
        let attributes = try manager.attributesOfItem(atPath: url.path)
        let size = isDirectory.boolValue ? 0 : (attributes[.size] as? NSNumber)?.doubleValue ?? 0
        let modified = (attributes[.modificationDate] as? Date)?.timeIntervalSince1970 ?? 0
        return NativeFileInfo(exists: true, isDirectory: isDirectory.boolValue, size: size, modifiedAt: modified * 1000)
      }
    }
  }

  func makeDirectory(uri: String, intermediates: Bool) throws -> any Promise<Void> {
    let url = try fileURL(uri)
    return .async(.utility) {
      try coding(uri) {
        var isDirectory: ObjCBool = false
        if FileManager.default.fileExists(atPath: url.path, isDirectory: &isDirectory) {
          if isDirectory.boolValue, intermediates { return }
          throw failure("exists", "\(uri) already exists.")
        }
        try FileManager.default.createDirectory(at: url, withIntermediateDirectories: intermediates)
      }
    }
  }

  func copy(from: String, to: String) throws -> any Promise<Void> {
    let source = try fileURL(from)
    let destination = try fileURL(to)
    return .async(.utility) {
      try coding(from) {
        try Self.requireTransfer(source, from, destination, to)
        try FileManager.default.copyItem(at: source, to: destination)
      }
    }
  }

  func move(from: String, to: String) throws -> any Promise<Void> {
    let source = try fileURL(from)
    let destination = try fileURL(to)
    return .async(.utility) {
      try coding(from) {
        try Self.requireTransfer(source, from, destination, to)
        try FileManager.default.moveItem(at: source, to: destination)
      }
    }
  }

  func download(
    id: String, url: String, to: String, headers: [String: String], progressIntervalMs: Double,
    onProgress: any Callback<(Double, Double), Void>
  ) throws -> any Promise<NativeDownloadResult> {
    guard let remote = URL(string: url), remote.scheme == "http" || remote.scheme == "https" else {
      throw failure("network", "\(url) is not an http(s) URL.")
    }
    let destination = try fileURL(to)
    var isDirectory: ObjCBool = false
    if FileManager.default.fileExists(atPath: destination.path, isDirectory: &isDirectory), isDirectory.boolValue {
      throw failure("is-a-directory", "\(to) is a directory.")
    }
    let download = Download(destination: destination, interval: progressIntervalMs / 1000) { loaded, total in
      onProgress.callAndForget(loaded, total)
    }
    var request = URLRequest(url: remote)
    for (name, value) in headers { request.setValue(value, forHTTPHeaderField: name) }
    // One session per download: its delegate is the download, and it is invalidated when it ends.
    let session = URLSession(configuration: .default, delegate: download, delegateQueue: nil)
    let task = session.downloadTask(with: request)
    lock.lock()
    downloads[id] = (task, download)
    lock.unlock()
    download.onDone = { [weak self] in
      guard let self else { return }
      self.lock.lock()
      self.downloads[id] = nil
      self.lock.unlock()
    }
    task.resume()
    return download.promise
  }

  func cancelDownload(id: String) throws {
    lock.lock()
    let entry = downloads[id]
    lock.unlock()
    guard let (task, download) = entry else { return }
    download.cancelled = true
    task.cancel()
  }

  private static func write(_ data: Data, to url: URL, append: Bool) throws {
    let manager = FileManager.default
    var isDirectory: ObjCBool = false
    let exists = manager.fileExists(atPath: url.path, isDirectory: &isDirectory)
    if exists, isDirectory.boolValue { throw failure("is-a-directory", "\(url.absoluteString) is a directory.") }
    if append, exists {
      let handle = try FileHandle(forWritingTo: url)
      defer { try? handle.close() }
      try handle.seekToEnd()
      try handle.write(contentsOf: data)
    } else {
      try data.write(to: url, options: .atomic)
    }
  }

  private static func requireFile(_ url: URL, _ uri: String) throws {
    var isDirectory: ObjCBool = false
    guard FileManager.default.fileExists(atPath: url.path, isDirectory: &isDirectory) else {
      throw failure("not-found", "\(uri) does not exist.")
    }
    if isDirectory.boolValue { throw failure("is-a-directory", "\(uri) is a directory.") }
  }

  /// A copy or move can go ahead: the source exists, the destination doesn't, its folder does, and it isn't inside the source.
  private static func requireTransfer(_ source: URL, _ from: String, _ destination: URL, _ to: String) throws {
    let manager = FileManager.default
    guard manager.fileExists(atPath: source.path) else { throw failure("not-found", "\(from) does not exist.") }
    try requireAbsent(destination, to)
    let parent = destination.deletingLastPathComponent()
    var isDirectory: ObjCBool = false
    guard manager.fileExists(atPath: parent.path, isDirectory: &isDirectory), isDirectory.boolValue else {
      throw failure("not-found", "\(directoryString(parent)) does not exist.")
    }
    let sourcePath = source.resolvingSymlinksInPath().path
    if destination.resolvingSymlinksInPath().path.hasPrefix(sourcePath + "/") {
      throw failure("io", "\(to) is inside \(from).")
    }
  }

  private static func requireAbsent(_ url: URL, _ uri: String) throws {
    if FileManager.default.fileExists(atPath: url.path) { throw failure("exists", "\(uri) already exists.") }
  }
}

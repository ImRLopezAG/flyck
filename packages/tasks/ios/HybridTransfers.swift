internal import Foundation
internal import NitroModules
internal import NitroUIRenderer

/// Runs transfers in a background `URLSession`, which iOS continues while the app is suspended or
/// killed, and keeps each result in a file until JavaScript receives it.
final class TransferStore: NSObject, URLSessionDownloadDelegate {
  static let shared = TransferStore()
  /// Scoped to the app: nsurlsessiond lets one process at a time hold a session identifier, and
  /// on the Simulator it keys sessions by executable name, which every NitroUI app shares, so a
  /// fixed identifier let another flyck app's session make every transfer here fail with -996.
  static let sessionIdentifier = "dev.flyck.transfers.\(Bundle.main.bundleIdentifier ?? "app")"

  private let lock = NSLock()
  private var listener: ((TransferResult) -> Void)?
  private var finishEvents: (() -> Void)?
  /// Where each finished download was moved, or why it could not be, until its task completes.
  private var moved: [Int: String] = [:]
  /// Tasks cancelled because a transfer with the same id started again. Their cancellation is
  /// not the transfer's result, so it is not reported.
  private var replaced: Set<Int> = []
  /// The tasks this launch started, by transfer id, so a restart marks the earlier ones replaced
  /// before they can complete. Tasks from an earlier launch are found with `getAllTasks`.
  private var running: [String: Set<Int>] = [:]
  private lazy var session: URLSession = {
    let configuration = URLSessionConfiguration.background(withIdentifier: Self.sessionIdentifier)
    configuration.sessionSendsLaunchEvents = true
    return URLSession(configuration: configuration, delegate: self, delegateQueue: nil)
  }()

  /// What the app needs again when a task completes: kept on the task itself, so it survives relaunches.
  private struct Description: Codable {
    let id: String
    let kind: String
    let file: String
  }

  func start(_ request: TransferRequest) throws {
    guard let url = URL(string: request.url), url.scheme == "https" || url.scheme == "http" else {
      throw RuntimeError("transfers: \(request.url) is not an http or https URL.")
    }
    if request.file.split(separator: "/").contains("..") {
      throw RuntimeError("transfers: file may not contain \"..\".")
    }
    var urlRequest = URLRequest(url: url)
    for (name, value) in zip(request.headerNames, request.headerValues) {
      urlRequest.setValue(value, forHTTPHeaderField: name)
    }
    let task: URLSessionTask
    switch request.kind {
    case .download:
      task = session.downloadTask(with: urlRequest)
    case .upload:
      urlRequest.httpMethod = request.method
      task = session.uploadTask(with: urlRequest, fromFile: Self.fileURL(request.file))
    }
    let description = Description(id: request.id, kind: request.kind.stringValue, file: request.file)
    task.taskDescription = String(data: try JSONEncoder().encode(description), encoding: .utf8)
    lock.lock()
    replaced.formUnion(running[request.id] ?? [])
    running[request.id] = [task.taskIdentifier]
    lock.unlock()
    // Cancel the earlier tasks of this id by task identifier, so the new one is left running
    // and the earlier ones' cancellation is not reported as this transfer failing.
    cancel(request.id, except: task.taskIdentifier, replacing: true)
    task.resume()
  }

  func cancel(_ id: String) {
    cancel(id, except: nil, replacing: false)
  }

  private func cancel(_ id: String, except kept: Int?, replacing: Bool) {
    session.getAllTasks { tasks in
      for task in tasks where task.taskIdentifier != kept && Self.describe(task)?.id == id {
        if replacing {
          self.lock.lock()
          self.replaced.insert(task.taskIdentifier)
          self.lock.unlock()
        }
        task.cancel()
      }
    }
  }

  /// Receives every result, starting with those kept from before. Results stay kept until acknowledged.
  func setListener(_ listener: @escaping (TransferResult) -> Void) {
    lock.lock()
    self.listener = listener
    let kept = Self.readKept()
    lock.unlock()
    // Touching the session reconnects it, so transfers that finished meanwhile report in.
    _ = session
    for result in kept { listener(Self.result(result)) }
  }

  /// Forgets the kept results of `id`, once an app subscriber received them.
  func acknowledge(_ id: String) {
    lock.lock()
    Self.writeKept(Self.readKept().filter { $0["id"] as? String != id })
    lock.unlock()
  }

  /// Called when iOS relaunches the app for the session's events.
  func reconnect(completionHandler: @escaping () -> Void) {
    lock.lock()
    finishEvents = completionHandler
    lock.unlock()
    _ = session
  }

  func urlSession(_ session: URLSession, downloadTask: URLSessionDownloadTask, didFinishDownloadingTo location: URL) {
    guard let description = Self.describe(downloadTask) else { return }
    // The temporary file is gone once this returns, so it moves now — but only a successful
    // response replaces the destination; an error body never overwrites a good file.
    let status = (downloadTask.response as? HTTPURLResponse)?.statusCode ?? 0
    var error: String?
    if (200..<300).contains(status) {
      error = Self.place(location, at: Self.fileURL(description.file))
    } else {
      error = "HTTP \(status)"
    }
    lock.lock()
    moved[downloadTask.taskIdentifier] = error ?? ""
    lock.unlock()
  }

  func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: (any Error)?) {
    guard let description = Self.describe(task) else { return }
    let status = (task.response as? HTTPURLResponse)?.statusCode ?? 0
    lock.lock()
    let moveError = moved.removeValue(forKey: task.taskIdentifier)
    let wasReplaced = replaced.remove(task.taskIdentifier) != nil
    running[description.id]?.remove(task.taskIdentifier)
    lock.unlock()
    // A cancelled transfer, whether cancelled by the app or replaced by a new one with the same
    // id, reports nothing, as on Android. A replaced task that ended any other way before its
    // cancellation landed (an error, or even finishing) is not this transfer's result either.
    if wasReplaced || (error as? URLError)?.code == .cancelled { return }
    var message = error?.localizedDescription
    if message == nil, let moveError, !moveError.isEmpty { message = moveError }
    if message == nil, !(200..<300).contains(status) { message = "HTTP \(status)" }
    let kept: [String: Any] = [
      "id": description.id, "kind": description.kind, "ok": message == nil,
      "status": status, "file": description.file, "error": message ?? NSNull(),
    ]
    lock.lock()
    let listener = self.listener
    Self.writeKept(Self.readKept() + [kept])
    lock.unlock()
    if let listener { DispatchQueue.main.async { listener(Self.result(kept)) } }
  }

  func urlSessionDidFinishEvents(forBackgroundURLSession session: URLSession) {
    lock.lock()
    let handler = finishEvents
    finishEvents = nil
    lock.unlock()
    if let handler { DispatchQueue.main.async(execute: handler) }
  }

  /// Moves `location` to `destination`, atomically replacing an existing file. Returns an error message.
  static func place(_ location: URL, at destination: URL) -> String? {
    let manager = FileManager.default
    do {
      try manager.createDirectory(at: destination.deletingLastPathComponent(), withIntermediateDirectories: true)
      if manager.fileExists(atPath: destination.path) {
        _ = try manager.replaceItemAt(destination, withItemAt: location)
      } else {
        try manager.moveItem(at: location, to: destination)
      }
      return nil
    } catch {
      return error.localizedDescription
    }
  }

  private static func describe(_ task: URLSessionTask) -> Description? {
    guard let text = task.taskDescription, let data = text.data(using: .utf8) else { return nil }
    return try? JSONDecoder().decode(Description.self, from: data)
  }

  /// An absolute path or `file://` URL as given; a relative path inside the app's Documents folder.
  static func fileURL(_ file: String) -> URL {
    if file.hasPrefix("file://"), let url = URL(string: file) { return url }
    if file.hasPrefix("/") { return URL(fileURLWithPath: file) }
    let documents = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
    return documents.appendingPathComponent(file)
  }

  private static func result(_ kept: [String: Any]) -> TransferResult {
    TransferResult(
      id: kept["id"] as? String ?? "",
      kind: TransferKind(fromString: kept["kind"] as? String ?? "") ?? .download,
      ok: kept["ok"] as? Bool ?? false,
      status: Double(kept["status"] as? Int ?? 0),
      file: kept["file"] as? String ?? "",
      error: kept["error"] as? String
    )
  }

  private static var keptURL: URL {
    let support = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
    return support.appendingPathComponent("flyck/transfers.json")
  }

  private static func readKept() -> [[String: Any]] {
    guard let data = try? Data(contentsOf: keptURL),
      let list = try? JSONSerialization.jsonObject(with: data) as? [[String: Any]]
    else { return [] }
    return list
  }

  private static func writeKept(_ list: [[String: Any]]) {
    let url = keptURL
    try? FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
    if let data = try? JSONSerialization.data(withJSONObject: list) { try? data.write(to: url, options: .atomic) }
  }
}

final class HybridTransfers: HybridTransfersSpec {
  func start(request: TransferRequest) throws {
    try TransferStore.shared.start(request)
  }

  func cancel(id: String) throws {
    TransferStore.shared.cancel(id)
  }

  func setListener(listener: any Callback<(TransferResult), Void>) throws {
    TransferStore.shared.setListener { result in
      do { try listener.callSync(result) } catch { UIErrorHandler.report(error) }
    }
  }

  func acknowledge(id: String) throws {
    TransferStore.shared.acknowledge(id)
  }
}

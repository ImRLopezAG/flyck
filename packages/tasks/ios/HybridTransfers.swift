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
  /// A download asks for this many bytes first; each verified chunk doubles it, up to `maxChunk`.
  /// A chunk cut short loses at most its own bytes, and fewer, larger chunks keep the background
  /// session from waiting between them.
  static let firstChunk: Int64 = 16 << 20
  static let maxChunk: Int64 = 128 << 20
  /// Failed chunk attempts in a row before the download reports failure, keeping its checkpoint.
  static let maxAttempts = 8
  /// Times the server's entity may change mid-download before it reports failure.
  static let maxRestarts = 3

  private let lock = NSLock()
  private var listener: ((TransferResult) -> Void)?
  private var finishEvents: (() -> Void)?
  /// What each finished download task's bytes led to, until the task completes.
  private var outcomes: [Int: Outcome] = [:]
  private lazy var session: URLSession = {
    let configuration = URLSessionConfiguration.background(withIdentifier: Self.sessionIdentifier)
    configuration.sessionSendsLaunchEvents = true
    return URLSession(configuration: configuration, delegate: self, delegateQueue: nil)
  }()

  private enum Outcome {
    /// More of the file is needed; `whole` asks for the entire entity in one request.
    case next(whole: Bool)
    /// The entity changed or the server sent the wrong bytes; the partial file is gone.
    case restart(String)
    /// The transfer ended with this HTTP status.
    case done(Int)
    case failed(String)
  }

  /// A transfer JavaScript started and has not cancelled, kept on disk so a chunked download
  /// continues across relaunches. `generation` changes on every start, so the tasks of a
  /// replaced or cancelled transfer never touch its files or report.
  private struct Job: Codable {
    let id: String
    let kind: String
    let url: String
    let file: String
    let method: String
    let headerNames: [String]
    let headerValues: [String]
    let generation: String
    var attempts: Int
    var restarts: Int
    var chunk: Int64
    var whole: Bool
  }

  /// What the app needs again when a task completes: kept on the task itself, so it survives relaunches.
  private struct Description: Codable {
    let id: String
    let kind: String
    let file: String
    let generation: String
    /// The first byte a download task asked for.
    let offset: Int64
  }

  func start(_ request: TransferRequest) throws {
    guard let url = URL(string: request.url), url.scheme == "https" || url.scheme == "http" else {
      throw RuntimeError("transfers: \(request.url) is not an http or https URL.")
    }
    if request.file.split(separator: "/").contains("..") {
      throw RuntimeError("transfers: file may not contain \"..\".")
    }
    let job = Job(
      id: request.id, kind: request.kind.stringValue, url: request.url, file: request.file, method: request.method,
      headerNames: request.headerNames, headerValues: request.headerValues, generation: UUID().uuidString,
      attempts: 0, restarts: 0, chunk: Self.firstChunk, whole: false)
    lock.lock()
    var jobs = Self.readJobs()
    jobs[job.id] = job
    Self.writeJobs(jobs)
    lock.unlock()
    // The earlier generation's tasks stop; they could not touch the files or report anyway.
    cancelStaleTasks(of: request.id)
    // Every file operation runs on the session's serial delegate queue, after any chunk the
    // earlier generation is still writing.
    session.delegateQueue.addOperation { self.launch(job.id, generation: job.generation) }
  }

  func cancel(_ id: String) {
    lock.lock()
    var jobs = Self.readJobs()
    jobs.removeValue(forKey: id)
    Self.writeJobs(jobs)
    lock.unlock()
    // A cancelled download keeps its verified checkpoint, so starting it again resumes.
    cancelStaleTasks(of: id)
  }

  private func cancelStaleTasks(of id: String) {
    session.getAllTasks { tasks in
      for task in tasks {
        guard let description = Self.describe(task), description.id == id, self.current(id, description.generation) == nil
        else { continue }
        task.cancel()
      }
    }
  }

  /// The current job for `id`, when `generation` is still its generation.
  private func current(_ id: String, _ generation: String? = nil) -> Job? {
    lock.lock()
    defer { lock.unlock() }
    guard let job = Self.readJobs()[id], generation == nil || job.generation == generation else { return nil }
    return job
  }

  private func update(_ job: Job) {
    lock.lock()
    var jobs = Self.readJobs()
    if jobs[job.id]?.generation == job.generation {
      jobs[job.id] = job
      Self.writeJobs(jobs)
    }
    lock.unlock()
  }

  /// Starts the job's next task: an upload, or the next chunk of a download. Delegate queue only.
  private func launch(_ id: String, generation: String) {
    guard let job = current(id, generation) else { return }
    guard let url = URL(string: job.url) else { return finish(job, status: 0, error: "Invalid URL.") }
    var request = URLRequest(url: url)
    for (name, value) in zip(job.headerNames, job.headerValues) {
      request.setValue(value, forHTTPHeaderField: name)
    }
    let task: URLSessionTask
    var offset: Int64 = 0
    if job.kind == "upload" {
      request.httpMethod = job.method
      task = session.uploadTask(with: request, fromFile: Self.fileURL(job.file))
    } else {
      // Compressed transfer encodings would make byte ranges and lengths meaningless.
      request.setValue("identity", forHTTPHeaderField: "Accept-Encoding")
      let partial = PartialDownload(destination: Self.fileURL(job.file))
      if job.whole {
        partial.discard()
      } else if let checkpoint = partial.checkpoint(for: job.url), checkpoint.length > 0 {
        if checkpoint.length == checkpoint.total {
          // Verified and complete, but the app stopped before placing it.
          do {
            try partial.place(partial.part)
            partial.discard()
            return finish(job, status: 200, error: nil)
          } catch {
            return finish(job, status: 0, error: error.localizedDescription)
          }
        }
        offset = checkpoint.length
        let end = checkpoint.length + min(job.chunk, checkpoint.total - checkpoint.length) - 1
        request.setValue("bytes=\(offset)-\(end)", forHTTPHeaderField: "Range")
        request.setValue(checkpoint.etag, forHTTPHeaderField: "If-Range")
      } else {
        request.setValue("bytes=0-\(job.chunk - 1)", forHTTPHeaderField: "Range")
      }
      task = session.downloadTask(with: request)
    }
    let description = Description(id: job.id, kind: job.kind, file: job.file, generation: job.generation, offset: offset)
    task.taskDescription = (try? JSONEncoder().encode(description)).flatMap { String(data: $0, encoding: .utf8) }
    task.resume()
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
    // The temporary file is gone once this returns, so its bytes are judged and kept now — but
    // only for the transfer's current generation, and never into the destination unverified.
    guard let description = Self.describe(downloadTask), let job = current(description.id, description.generation)
    else { return }
    let outcome = Self.receive(location, of: job, from: description.offset, response: downloadTask.response)
    lock.lock()
    outcomes[downloadTask.taskIdentifier] = outcome
    lock.unlock()
  }

  /// Verifies a chunk against the checkpoint and either appends it, places the file, or discards.
  private static func receive(_ location: URL, of job: Job, from offset: Int64, response: URLResponse?) -> Outcome {
    let http = response as? HTTPURLResponse
    let status = http?.statusCode ?? 0
    let partial = PartialDownload(destination: fileURL(job.file))
    let received = (try? FileManager.default.attributesOfItem(atPath: location.path)[.size] as? NSNumber)?.int64Value ?? -1
    let contentLength = http?.value(forHTTPHeaderField: "Content-Length").flatMap { Int64($0.trimmingCharacters(in: .whitespaces)) } ?? -1
    let verdict = DownloadRanges.judge(
      status: status, contentRange: http?.value(forHTTPHeaderField: "Content-Range"),
      etag: http?.value(forHTTPHeaderField: "ETag"), contentLength: contentLength, received: received, offset: offset,
      checkpoint: offset > 0 ? partial.checkpoint(for: job.url) : nil)
    switch verdict {
    case .append(let etag, let total, let end):
      do {
        let checkpoint = try partial.append(location, at: offset, url: job.url, etag: etag, total: total)
        if checkpoint.length != end + 1 {
          partial.discard()
          return .restart("the partial file holds \(checkpoint.length) bytes, not \(end + 1)")
        }
        guard checkpoint.length == total else { return .next(whole: false) }
        try partial.place(partial.part)
        partial.discard()
        return .done(status)
      } catch {
        return .failed(error.localizedDescription)
      }
    case .whole:
      // The whole entity, new or changed: it replaces any partial bytes and becomes the file.
      partial.discard()
      do {
        try partial.place(location)
        return .done(status)
      } catch {
        return .failed(error.localizedDescription)
      }
    case .needWhole(let reason):
      if job.whole { return .failed(reason) }
      partial.discard()
      return .next(whole: true)
    case .restart(let reason):
      partial.discard()
      return .restart(reason)
    case .httpError(let code):
      // The checkpoint stays for a later start; the destination is untouched.
      return (200..<300).contains(code) ? .failed("Unexpected download status \(code)") : .done(code)
    }
  }

  func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: (any Error)?) {
    guard let description = Self.describe(task) else { return }
    lock.lock()
    let outcome = outcomes.removeValue(forKey: task.taskIdentifier)
    lock.unlock()
    // A cancelled transfer, whether cancelled by the app or replaced by a new one with the same
    // id, reports nothing, as on Android: its job is gone or has a new generation.
    guard var job = current(description.id, description.generation) else { return }
    let status = (task.response as? HTTPURLResponse)?.statusCode ?? 0
    if job.kind == "upload" {
      var message = error?.localizedDescription
      if message == nil, !(200..<300).contains(status) { message = "HTTP \(status)" }
      return finish(job, status: status, error: message)
    }
    switch outcome {
    case .done(let code):
      finish(job, status: code, error: (200..<300).contains(code) ? nil : "HTTP \(code)")
    case .failed(let message):
      finish(job, status: status, error: message)
    case .next(let whole):
      job.attempts = 0
      job.whole = job.whole || whole
      job.chunk = min(Self.maxChunk, job.chunk * 2)
      update(job)
      launch(job.id, generation: job.generation)
    case .restart(let reason):
      job.restarts += 1
      job.attempts = 0
      job.chunk = Self.firstChunk
      if job.restarts > Self.maxRestarts { return finish(job, status: status, error: "The download kept changing: \(reason).") }
      update(job)
      launch(job.id, generation: job.generation)
    case nil:
      // No bytes arrived (a network error): retry from the checkpoint, a bounded number of times.
      job.attempts += 1
      if job.attempts >= Self.maxAttempts {
        return finish(job, status: status, error: error?.localizedDescription ?? "The download failed.")
      }
      update(job)
      launch(job.id, generation: job.generation)
    }
  }

  /// Reports the job's result, keeping it until JavaScript acknowledges it, and forgets the job.
  private func finish(_ job: Job, status: Int, error message: String?) {
    let kept: [String: Any] = [
      "id": job.id, "kind": job.kind, "ok": message == nil,
      "status": status, "file": job.file, "error": message ?? NSNull(),
    ]
    lock.lock()
    var jobs = Self.readJobs()
    guard jobs[job.id]?.generation == job.generation else {
      lock.unlock()
      return
    }
    jobs.removeValue(forKey: job.id)
    Self.writeJobs(jobs)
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

  private static var jobsURL: URL {
    let support = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
    return support.appendingPathComponent("flyck/transfer-jobs.json")
  }

  /// Running transfers by id. Called with `lock` held.
  private static func readJobs() -> [String: Job] {
    guard let data = try? Data(contentsOf: jobsURL) else { return [:] }
    return (try? JSONDecoder().decode([String: Job].self, from: data)) ?? [:]
  }

  private static func writeJobs(_ jobs: [String: Job]) {
    var url = jobsURL
    try? FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
    guard let data = try? JSONEncoder().encode(jobs) else { return }
    // It holds request headers, such as authorization: device-only, readable after first unlock.
    #if os(iOS)
      try? data.write(to: url, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    #else
      try? data.write(to: url, options: .atomic)
    #endif
    var values = URLResourceValues()
    values.isExcludedFromBackup = true
    try? url.setResourceValues(values)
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

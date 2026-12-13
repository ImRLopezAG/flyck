internal import Foundation
internal import JavaScriptCore
internal import NitroModules
internal import NitroUIRenderer

/// One isolated worker: its own `JSVirtualMachine` on its own thread, so its JavaScript shares no
/// heap, globals or thread with the app's Hermes runtime and never blocks the main thread. Jobs
/// run one at a time; only JSON text goes in and out.
///
/// JavaScriptCore's public API cannot interrupt running JavaScript, so cancelling or terminating
/// a running job drops its result at once and lets the job see `job.isCancelled()`; the thread
/// ends once that job returns. Support reports `preemptive: false` for that reason.
final class WorkerThread {
  struct Job {
    let id: String
    let input: String
  }

  let id: String
  private let emit: (WorkerEvent) -> Void
  private let condition = NSCondition()
  private var queue: [Job] = []
  private var running: String?
  /// Running jobs whose result is dropped: cancelled, or the worker was terminated meanwhile.
  private var dropped: Set<String> = []
  private var terminated = false

  init(id: String, source: String, emit: @escaping (WorkerEvent) -> Void) {
    self.id = id
    self.emit = emit
    let thread = Thread { [self] in self.main(source) }
    thread.name = "flyck.worker"
    thread.qualityOfService = .userInitiated
    // JavaScriptCore bounds recursion by the thread's stack; the 512 KB default is shallow.
    thread.stackSize = 4 << 20
    thread.start()
  }

  func post(_ job: Job) {
    condition.lock()
    if terminated {
      condition.unlock()
      send(job.id, .terminated, "worker: the worker was terminated.")
      return
    }
    queue.append(job)
    condition.signal()
    condition.unlock()
  }

  func cancel(_ jobId: String) {
    condition.lock()
    var found = false
    if let index = queue.firstIndex(where: { $0.id == jobId }) {
      queue.remove(at: index)
      found = true
    } else if running == jobId {
      dropped.insert(jobId)
      found = true
    }
    condition.unlock()
    if found { send(jobId, .cancelled, "") }
  }

  func terminate() {
    condition.lock()
    if terminated {
      condition.unlock()
      return
    }
    terminated = true
    let pending = queue.map(\.id) + (running.map { [$0] } ?? [])
    if let running { dropped.insert(running) }
    queue.removeAll()
    condition.broadcast()
    condition.unlock()
    for jobId in pending { send(jobId, .terminated, "worker: the worker was terminated.") }
  }

  /// Read by `job.isCancelled()` from the worker's thread while the main thread may cancel.
  private func isDropped(_ jobId: String) -> Bool {
    condition.lock()
    defer { condition.unlock() }
    return terminated || dropped.contains(jobId)
  }

  private func send(_ jobId: String, _ kind: WorkerEventKind, _ payload: String) {
    emit(WorkerEvent(workerId: id, jobId: jobId, kind: kind, payload: payload))
  }

  private func main(_ source: String) {
    autoreleasepool {
      guard let machine = JSVirtualMachine(), let context = JSContext(virtualMachine: machine) else {
        finishStarting(error: "worker: JavaScriptCore could not create a context.", kind: .unsupported)
        return
      }
      context.name = "flyck worker"
      let isCancelled: @convention(block) (String) -> Bool = { [weak self] jobId in
        self?.isDropped(jobId) ?? true
      }
      context.setObject(isCancelled, forKeyedSubscript: "__flyckIsCancelled" as NSString)
      context.evaluateScript(source)
      if let exception = context.exception {
        finishStarting(error: "worker: the worker's source threw: \(exception)", kind: .error)
        return
      }
      runJobs(in: context)
    }
  }

  private func finishStarting(error: String, kind: WorkerEventKind) {
    condition.lock()
    terminated = true
    queue.removeAll()
    condition.unlock()
    // An empty job id fails the worker, and every job JavaScript has for it.
    send("", kind, error)
  }

  private func runJobs(in context: JSContext) {
    while true {
      condition.lock()
      while queue.isEmpty && !terminated { condition.wait() }
      if terminated {
        condition.unlock()
        return
      }
      let job = queue.removeFirst()
      running = job.id
      condition.unlock()

      let envelope = autoreleasepool { Self.run(job, in: context) }

      condition.lock()
      running = nil
      let drop = dropped.remove(job.id) != nil || terminated
      condition.unlock()
      if !drop { send(job.id, .result, envelope) }
    }
  }

  /// Calls the prelude's `__flyckRun`, whose promise settles to a JSON envelope string. Workers
  /// have no timers or I/O, so every promise they make settles while JavaScriptCore drains
  /// microtasks at the end of this API call; one that stays pending never would.
  private static func run(_ job: Job, in context: JSContext) -> String {
    context.exception = nil
    var settled: String?
    let done: @convention(block) (JSValue) -> Void = { value in settled = value.toString() }
    let promise = context.objectForKeyedSubscript("__flyckRun")?.call(withArguments: [job.id, job.input])
    if context.exception == nil { promise?.invokeMethod("then", withArguments: [done]) }
    if let exception = context.exception {
      context.exception = nil
      return failure("Error", exception.toString() ?? "The job threw.")
    }
    return settled ?? failure("Error", "The job's promise never settled; workers have no timers or I/O to wait on.")
  }

  private static func failure(_ name: String, _ message: String) -> String {
    let object = ["ok": false, "name": name, "error": message] as [String: Any]
    guard let data = try? JSONSerialization.data(withJSONObject: object), let text = String(data: data, encoding: .utf8)
    else { return #"{"ok":false,"name":"Error","error":"The job failed."}"# }
    return text
  }
}

/// Every worker this JavaScript runtime owns, by id, and the listener their events go to.
final class WorkerRegistry {
  deinit {
    for worker in workers.values { worker.terminate() }
  }

  private let lock = NSLock()
  private var workers: [String: WorkerThread] = [:]
  private var listener: ((WorkerEvent) -> Void)?

  func setListener(_ next: @escaping (WorkerEvent) -> Void) {
    lock.lock()
    listener = next
    lock.unlock()
  }

  func create(id: String, source: String) {
    lock.lock()
    let exists = workers[id] != nil
    if !exists {
      workers[id] = WorkerThread(id: id, source: source) { [weak self] event in self?.deliver(event) }
    }
    lock.unlock()
    if exists { deliver(WorkerEvent(workerId: id, jobId: "", kind: .error, payload: "worker: \(id) already exists.")) }
  }

  func post(id: String, jobId: String, input: String) {
    guard let worker = worker(id) else {
      deliver(WorkerEvent(workerId: id, jobId: jobId, kind: .terminated, payload: "worker: the worker is gone."))
      return
    }
    worker.post(WorkerThread.Job(id: jobId, input: input))
  }

  func cancel(id: String, jobId: String) {
    worker(id)?.cancel(jobId)
  }

  func terminate(id: String) {
    lock.lock()
    let worker = workers.removeValue(forKey: id)
    lock.unlock()
    worker?.terminate()
  }

  private func worker(_ id: String) -> WorkerThread? {
    lock.lock()
    defer { lock.unlock() }
    return workers[id]
  }

  private func deliver(_ event: WorkerEvent) {
    if event.jobId.isEmpty {
      // The worker failed to start, so it is gone.
      lock.lock()
      workers.removeValue(forKey: event.workerId)
      lock.unlock()
    }
    // The app's JavaScript runs on the main thread.
    DispatchQueue.main.async { [weak self] in
      guard let self else { return }
      self.lock.lock()
      let listener = self.listener
      self.lock.unlock()
      listener?(event)
    }
  }
}

final class HybridWorkers: HybridWorkersSpec {
  private let registry = WorkerRegistry()

  func support() throws -> WorkerSupport {
    WorkerSupport(supported: true, preemptive: false, reason: "", engine: "javascriptcore")
  }

  func setListener(listener: any Callback<(WorkerEvent), Void>) throws {
    registry.setListener { event in
      do { try listener.callSync(event) } catch { UIErrorHandler.report(error) }
    }
  }

  func create(workerId: String, source: String) throws {
    registry.create(id: workerId, source: source)
  }

  func post(workerId: String, jobId: String, input: String) throws {
    registry.post(id: workerId, jobId: jobId, input: input)
  }

  func cancel(workerId: String, jobId: String) throws {
    registry.cancel(id: workerId, jobId: jobId)
  }

  func terminate(workerId: String) throws {
    registry.terminate(id: workerId)
  }
}

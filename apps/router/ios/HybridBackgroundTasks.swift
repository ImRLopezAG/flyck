internal import BackgroundTasks
internal import Foundation
internal import NitroModules
internal import NitroUIRenderer
internal import NitroUIRuntime
internal import os
internal import UIKit

/// A background run the OS started, until JavaScript completes it or its deadline arrives.
struct TaskRun {
  let id = UUID().uuidString
  let taskId: String
  /// Tells the OS the run is over.
  let finish: (Bool) -> Void
}

/// Hands background runs to JavaScript on the main thread. Runs that start before JavaScript
/// sets its handler wait for it, except in Debug with no dev runtime, where they are skipped.
final class TaskDispatcher {
  static let shared = TaskDispatcher()
  static let log = Logger(subsystem: "dev.nitro-router", category: "background")

  private var onRun: ((String, String) -> Void)?
  private var onExpire: ((String) -> Void)?
  private var waiting: [TaskRun] = []
  private var running: [String: TaskRun] = [:]

  func setHandler(onRun: @escaping (String, String) -> Void, onExpire: @escaping (String) -> Void) {
    onMain {
      self.onRun = onRun
      self.onExpire = onExpire
      let waiting = self.waiting
      self.waiting = []
      for run in waiting { self.start(run) }
    }
  }

  /// Starts `run` in JavaScript, and returns its id for `expire`.
  @discardableResult
  func dispatch(_ run: TaskRun) -> String {
    onMain {
      if self.onRun != nil {
        self.start(run)
      } else if Self.isDebugWithoutRuntime {
        Self.log.info(
          "Skipped background task \(run.taskId, privacy: .public): no dev runtime is running. Open the app connected to the dev server to run it in Debug."
        )
        run.finish(false)
      } else {
        self.waiting.append(run)
      }
    }
    return run.id
  }

  /// The OS deadline arrived: JavaScript's signal aborts and the run ends unsuccessfully.
  func expire(_ runId: String) {
    onMain {
      if let index = self.waiting.firstIndex(where: { $0.id == runId }) {
        self.waiting.remove(at: index).finish(false)
        return
      }
      guard let run = self.running.removeValue(forKey: runId) else { return }
      self.onExpire?(runId)
      run.finish(false)
    }
  }

  func complete(_ runId: String, success: Bool) {
    onMain { self.running.removeValue(forKey: runId)?.finish(success) }
  }

  private func start(_ run: TaskRun) {
    running[run.id] = run
    onRun?(run.taskId, run.id)
  }

  /// Debug JavaScript comes from the dev server, and a background launch has no launcher to
  /// connect to it, so only a runtime the developer started runs tasks.
  private static var isDebugWithoutRuntime: Bool {
    #if DEBUG
    return NitroUIAppDelegate.devLoader != nil
    #else
    return false
    #endif
  }

  private func onMain(_ work: @escaping () -> Void) {
    if Thread.isMainThread { work() } else { DispatchQueue.main.async(execute: work) }
  }
}

final class HybridBackgroundTasks: HybridBackgroundTasksSpec {
  func setHandler(
    onRun: any Callback<(String, String), Void>,
    onExpire: any Callback<(String), Void>
  ) throws {
    TaskDispatcher.shared.setHandler(
      onRun: { taskId, runId in Self.call { try onRun.callSync(taskId, runId) } },
      onExpire: { runId in Self.call { try onExpire.callSync(runId) } }
    )
  }

  func complete(runId: String, success: Bool) throws {
    TaskDispatcher.shared.complete(runId, success: success)
  }

  func schedule(taskId: String, schedule: NativeTaskSchedule) throws -> Bool {
    guard TaskIdentifiers.permitted().contains(TaskIdentifiers.identifier(of: taskId)) else { return false }
    TaskSchedules.save(taskId, schedule)
    TaskSchedules.submit(taskId)
    return true
  }

  func cancel(taskId: String) throws {
    TaskSchedules.remove(taskId)
    BGTaskScheduler.shared.cancel(taskRequestWithIdentifier: TaskIdentifiers.identifier(of: taskId))
  }

  func beginFinish(onExpire: any Callback<(), Void>) throws -> String {
    var id = UIBackgroundTaskIdentifier.invalid
    let begin = {
      id = UIApplication.shared.beginBackgroundTask(withName: "nitro-router.finishInBackground") {
        Self.call { try onExpire.callSync() }
        UIApplication.shared.endBackgroundTask(id)
      }
    }
    if Thread.isMainThread { begin() } else { DispatchQueue.main.sync(execute: begin) }
    return String(id.rawValue)
  }

  func endFinish(token: String) throws {
    guard let raw = Int(token) else { return }
    DispatchQueue.main.async { UIApplication.shared.endBackgroundTask(UIBackgroundTaskIdentifier(rawValue: raw)) }
  }

  private static func call(_ body: () throws -> Void) {
    do { try body() } catch { UIErrorHandler.report(error) }
  }
}

/// Each task's schedule, kept so the app resubmits it after every run, as iOS requires.
enum TaskSchedules {
  private static let key = "dev.nitro-router.task-schedules"

  static func save(_ taskId: String, _ schedule: NativeTaskSchedule) {
    var all = stored()
    all[taskId] = [
      "intervalSeconds": schedule.intervalSeconds,
      "network": schedule.network.stringValue,
      "charging": schedule.charging,
    ]
    UserDefaults.standard.set(all, forKey: key)
  }

  static func remove(_ taskId: String) {
    var all = stored()
    all.removeValue(forKey: taskId)
    UserDefaults.standard.set(all, forKey: key)
  }

  /// Asks iOS for the task's next run: a processing task when it needs power or an unmetered
  /// network, an app refresh otherwise. The simulator refuses, which only logs.
  static func submit(_ taskId: String) {
    guard let entry = stored()[taskId] as? [String: Any],
      let interval = entry["intervalSeconds"] as? Double
    else { return }
    let network = entry["network"] as? String ?? "none"
    let charging = entry["charging"] as? Bool ?? false
    let identifier = TaskIdentifiers.identifier(of: taskId)
    let request: BGTaskRequest
    if charging || network == "unmetered" {
      let processing = BGProcessingTaskRequest(identifier: identifier)
      processing.requiresExternalPower = charging
      processing.requiresNetworkConnectivity = network != "none"
      request = processing
    } else {
      request = BGAppRefreshTaskRequest(identifier: identifier)
    }
    request.earliestBeginDate = Date(timeIntervalSinceNow: interval)
    do {
      try BGTaskScheduler.shared.submit(request)
    } catch {
      TaskDispatcher.log.info("Could not schedule background task \(taskId, privacy: .public): \(error.localizedDescription, privacy: .public)")
    }
  }

  private static func stored() -> [String: Any] {
    UserDefaults.standard.dictionary(forKey: key) ?? [:]
  }
}

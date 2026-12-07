internal import BackgroundTasks
public import Flyck
internal import Foundation

/// Registers a handler for each background task `flyck setup` lists in Info.plist. iOS accepts
/// handlers only until launch finishes, before the app's JavaScript could add them.
public final class BackgroundTasksAppDelegateSubscriber: FlyckAppDelegateSubscriber {
  public init() {}

  public func applicationDidFinishLaunching(_ launchOptions: [AnyHashable: Any]?) {
    for identifier in TaskIdentifiers.permitted() {
      guard let taskId = TaskIdentifiers.taskId(of: identifier) else { continue }
      BGTaskScheduler.shared.register(forTaskWithIdentifier: identifier, using: nil) { task in
        Self.run(task, taskId: taskId)
      }
    }
  }

  private static func run(_ task: BGTask, taskId: String) {
    // iOS runs a request once, so the next run is asked for at the start of this one.
    TaskSchedules.submit(taskId)
    let runId = TaskDispatcher.shared.dispatch(
      TaskRun(taskId: taskId, finish: { success in task.setTaskCompleted(success: success) })
    )
    task.expirationHandler = { TaskDispatcher.shared.expire(runId) }
  }
}

/// The background task identifiers `flyck setup` writes: one per file in `src/tasks/`.
enum TaskIdentifiers {
  static let prefix = "dev.flyck.task."

  static func identifier(of taskId: String) -> String { prefix + taskId }

  static func taskId(of identifier: String) -> String? {
    identifier.hasPrefix(prefix) ? String(identifier.dropFirst(prefix.count)) : nil
  }

  static func permitted() -> [String] {
    Bundle.main.object(forInfoDictionaryKey: "BGTaskSchedulerPermittedIdentifiers") as? [String] ?? []
  }
}

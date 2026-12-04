public import BackgroundTasks
internal import Foundation
public import NitroUIRuntime
public import UIKit

/// The app delegate of a nitro-router app: Nitro UI's, plus the background tasks `nitro-router
/// setup` lists in Info.plist. Nitro UI runs the JavaScript in `didFinishLaunching`, before any
/// scene connects, so a background launch runs tasks with no window; the router mounts its
/// navigators only when a scene connects. Adopt it by making the app's `AppDelegate` subclass it.
open class NitroRouterAppDelegate: NitroUIAppDelegate {
  open override func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?
  ) -> Bool {
    // iOS accepts handlers only until launch finishes, before the app's JavaScript could add them.
    for identifier in TaskIdentifiers.permitted() {
      guard let taskId = TaskIdentifiers.taskId(of: identifier) else { continue }
      BGTaskScheduler.shared.register(forTaskWithIdentifier: identifier, using: nil) { task in
        Self.run(task, taskId: taskId)
      }
    }
    return super.application(application, didFinishLaunchingWithOptions: launchOptions)
  }

  /// Background transfers that finished while the app was not running: the session reconnects
  /// and delivers them. Subclasses that override this call `super`.
  open func application(
    _ application: UIApplication,
    handleEventsForBackgroundURLSession identifier: String,
    completionHandler: @escaping () -> Void
  ) {
    guard identifier == TransferStore.sessionIdentifier else { return completionHandler() }
    TransferStore.shared.reconnect(completionHandler: completionHandler)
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

/// The background task identifiers `nitro-router setup` writes: one per file in `src/tasks/`.
enum TaskIdentifiers {
  static let prefix = "dev.nitrorouter.task."

  static func identifier(of taskId: String) -> String { prefix + taskId }

  static func taskId(of identifier: String) -> String? {
    identifier.hasPrefix(prefix) ? String(identifier.dropFirst(prefix.count)) : nil
  }

  static func permitted() -> [String] {
    Bundle.main.object(forInfoDictionaryKey: "BGTaskSchedulerPermittedIdentifiers") as? [String] ?? []
  }
}

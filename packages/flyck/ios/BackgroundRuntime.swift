internal import NitroUIRuntime

/// Whether background work can reach JavaScript in Debug. Silent pushes ask it before they wait
/// for a handler; `@flyck/tasks` keeps its own copy for background tasks.
enum TaskDispatcher {
  /// Debug JavaScript comes from the dev server, and a background launch has no launcher to
  /// connect to it, so only a runtime the developer started runs background work.
  static var isDebugWithoutRuntime: Bool {
    #if DEBUG
    return NitroUIAppDelegate.devLoader != nil
    #else
    return false
    #endif
  }
}

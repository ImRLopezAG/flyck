internal import Flyck
#if canImport(ActivityKit)
public import ActivityKit
internal import Foundation

/// The attributes of the Live Activities `LiveActivity.start` runs: a name the app's widget
/// extension switches on, and a JSON content state with the URL a tap opens. The extension
/// declares the same type, field for field, so ActivityKit matches the two.
@available(iOS 16.1, *)
public struct FlyckActivityAttributes: ActivityAttributes {
  public struct ContentState: Codable, Hashable {
    /// The state `LiveActivity.start` and `update` were given, as JSON.
    public var json: String
    /// What a tap on the activity opens.
    public var url: String?

    public init(json: String, url: String?) {
      self.json = json
      self.url = url
    }
  }

  /// The name passed to `LiveActivity.start`, telling the extension which UI to show.
  public var name: String

  public init(name: String) {
    self.name = name
  }
}
#endif

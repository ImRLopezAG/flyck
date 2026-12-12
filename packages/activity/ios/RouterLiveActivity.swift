internal import Flyck
#if canImport(ActivityKit)
public import ActivityKit
public import Foundation

/// The attributes of the Live Activities `LiveActivity.start` runs: a name the app's widget
/// extension switches on, and a content state with the whole JSON state, the URL a tap opens and
/// the typed fields flyck reads from the state. The extension declares the same type, field for
/// field, so ActivityKit matches the two. The typed fields are optional, so an extension that
/// declares only `json` and `url` still decodes the state.
@available(iOS 16.1, *)
public struct FlyckActivityAttributes: ActivityAttributes {
  public struct ContentState: Codable, Hashable {
    /// The state `LiveActivity.start` and `update` were given, as JSON.
    public var json: String
    /// What a tap on the activity opens.
    public var url: String?
    /// The state's `title`.
    public var title: String?
    /// The state's `text`.
    public var text: String?
    /// The state's `short`: about 5 characters, for compact trailing.
    public var short: String?
    /// The state's `progress`, 0 to 100.
    public var progress: Double?
    /// The state's `endsAt`, for a countdown such as `Text(timerInterval:)`.
    public var endsAt: Date?
    /// The state's `icon`, an SF Symbol name.
    public var icon: String?

    public init(
      json: String,
      url: String?,
      title: String? = nil,
      text: String? = nil,
      short: String? = nil,
      progress: Double? = nil,
      endsAt: Date? = nil,
      icon: String? = nil
    ) {
      self.json = json
      self.url = url
      self.title = title
      self.text = text
      self.short = short
      self.progress = progress
      self.endsAt = endsAt
      self.icon = icon
    }
  }

  /// The name passed to `LiveActivity.start`, telling the extension which UI to show.
  public var name: String

  public init(name: String) {
    self.name = name
  }
}
#endif

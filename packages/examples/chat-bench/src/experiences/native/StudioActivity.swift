#if os(iOS) && canImport(ActivityKit) && canImport(WidgetKit)
import ActivityKit
import SwiftUI
import WidgetKit

// Include in the widget extension only. Keep the wire fields in sync with FlyckActivityAttributes.
@available(iOSApplicationExtension 16.1, *)
struct FlyckActivityAttributes: ActivityAttributes {
  struct ContentState: Codable, Hashable {
    let json: String
    let url: String?
    let title: String?
    let text: String?
    let short: String?
    let progress: Double?
    let icon: String?
  }
  let name: String
}

@available(iOSApplicationExtension 16.1, *)
struct StudioActivity: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: FlyckActivityAttributes.self) { context in
      let state = context.state
      VStack(alignment: .leading, spacing: 8) {
        Label(state.title ?? context.attributes.name, systemImage: state.icon ?? "arrow.up.circle")
          .font(.headline)
        Text(state.text ?? "")
        ProgressView(value: state.progress ?? 0, total: 100)
      }
      .padding()
      .widgetURL(state.url.flatMap { URL(string: $0) })
    } dynamicIsland: { context in
      let state = context.state
      let icon = state.icon ?? "arrow.up.circle"
      return DynamicIsland {
        DynamicIslandExpandedRegion(.leading) { Image(systemName: icon) }
        DynamicIslandExpandedRegion(.center) { Text(state.title ?? context.attributes.name) }
        DynamicIslandExpandedRegion(.trailing) { Text(state.short ?? "").monospacedDigit() }
        DynamicIslandExpandedRegion(.bottom) {
          ProgressView(value: state.progress ?? 0, total: 100) { Text(state.text ?? "") }
        }
      } compactLeading: {
        Image(systemName: icon)
      } compactTrailing: {
        Text(state.short ?? "").monospacedDigit()
      } minimal: {
        Image(systemName: icon)
      }
      .widgetURL(state.url.flatMap { URL(string: $0) })
    }
  }
}
#endif

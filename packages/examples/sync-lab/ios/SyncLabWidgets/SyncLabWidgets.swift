import ActivityKit
import SwiftUI
import WidgetKit

// The sample widget and Live Activity for nitro-router's activity APIs. App-owned example code:
// the app writes JSON with setWidgetData and starts activities with LiveActivity.start.

private let appGroup = "group.com.example.synclab"

/// The same type as nitro-router's, field for field, so ActivityKit matches the two.
struct NitroRouterActivityAttributes: ActivityAttributes {
  struct ContentState: Codable, Hashable {
    var json: String
    var url: String?
  }

  var name: String
}

/// What `setWidgetData('today', { title, url })` wrote.
struct Today: Decodable {
  var title: String
  var url: String?
}

struct TodayEntry: TimelineEntry {
  let date: Date
  let today: Today?
}

struct TodayProvider: TimelineProvider {
  func placeholder(in context: Context) -> TodayEntry { TodayEntry(date: .now, today: nil) }

  func getSnapshot(in context: Context, completion: @escaping (TodayEntry) -> Void) {
    completion(entry())
  }

  func getTimeline(in context: Context, completion: @escaping (Timeline<TodayEntry>) -> Void) {
    completion(Timeline(entries: [entry()], policy: .never))
  }

  private func entry() -> TodayEntry {
    let json = UserDefaults(suiteName: appGroup)?.string(forKey: "today")
    let today = json.flatMap { try? JSONDecoder().decode(Today.self, from: Data($0.utf8)) }
    return TodayEntry(date: .now, today: today)
  }
}

struct TodayWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "today", provider: TodayProvider()) { entry in
      VStack(alignment: .leading, spacing: 4) {
        Text("Sync lab").font(.caption).foregroundStyle(.secondary)
        Text(entry.today?.title ?? "Nothing yet").font(.headline)
      }
      .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
      .containerBackground(.fill.tertiary, for: .widget)
      .widgetURL(entry.today?.url.flatMap(URL.init(string:)))
    }
    .configurationDisplayName("Today")
    .supportedFamilies([.systemSmall, .systemMedium])
  }
}

/// The content state a `delivery` activity's JSON holds.
struct Delivery: Decodable {
  var title: String
  var text: String?
  var progress: Int?
}

struct DeliveryActivity: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: NitroRouterActivityAttributes.self) { context in
      let delivery = try? JSONDecoder().decode(Delivery.self, from: Data(context.state.json.utf8))
      VStack(alignment: .leading, spacing: 6) {
        Text(delivery?.title ?? context.attributes.name).font(.headline)
        if let text = delivery?.text { Text(text).font(.subheadline) }
        if let progress = delivery?.progress { ProgressView(value: Double(progress), total: 100) }
      }
      .padding()
      .widgetURL(context.state.url.flatMap(URL.init(string:)))
    } dynamicIsland: { context in
      DynamicIsland {
        DynamicIslandExpandedRegion(.center) { Text(context.attributes.name) }
      } compactLeading: {
        Image(systemName: "shippingbox")
      } compactTrailing: {
        Text("…")
      } minimal: {
        Image(systemName: "shippingbox")
      }
      .widgetURL(context.state.url.flatMap(URL.init(string:)))
    }
  }
}

@main
struct SyncLabWidgets: WidgetBundle {
  var body: some Widget {
    TodayWidget()
    DeliveryActivity()
  }
}

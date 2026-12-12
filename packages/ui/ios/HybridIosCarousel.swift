internal import NitroModules
internal import NitroUIRenderer
internal import SwiftUI
internal import UIKit

/// The tiles of a carousel; SwiftUI lays them out and snaps the scroll to them.
private struct CarouselTiles: SwiftUI.View {
  let items: [IosCarouselItem]
  let itemWidth: CGFloat
  let radius: CGFloat
  let fallback: SwiftUI.Color
  let onPress: (Int) -> Void

  var body: some SwiftUI.View {
    let row = LazyHStack(spacing: 8) {
      ForEach(Array(items.enumerated()), id: \.offset) { index, item in
        Button { onPress(index) } label: { tile(item) }
          .buttonStyle(.plain)
          .frame(width: itemWidth)
          .frame(maxHeight: .infinity)
          .accessibilityLabel(item.title)
      }
    }
    .padding(.horizontal, 16)
    if #available(iOS 17.0, *) {
      ScrollView(.horizontal, showsIndicators: false) { row.scrollTargetLayout() }
        .scrollTargetBehavior(.viewAligned)
    } else {
      ScrollView(.horizontal, showsIndicators: false) { row }
    }
  }

  private func tile(_ item: IosCarouselItem) -> some SwiftUI.View {
    let shape = RoundedRectangle(cornerRadius: radius, style: .continuous)
    return shape
      .fill(themeTint(item.color).map { SwiftUI.Color(uiColor: $0) } ?? fallback)
      .overlay {
        if !item.icon.isEmpty {
          Image(systemName: item.icon).font(.system(size: 40)).foregroundStyle(.white)
        }
      }
      .overlay(alignment: .bottomLeading) {
        Text(item.title).font(.system(size: 16, weight: .medium)).foregroundStyle(.white).padding(16)
      }
      .contentShape(shape)
  }
}

/// A horizontal carousel of coloured tiles: a SwiftUI ScrollView that snaps to its tiles.
final class HybridIosCarousel: HybridIosCarouselSpec {
  typealias AllowedChildrenType = Never

  let layoutNode = LayoutNode()
  private let hosted: HostedContent
  var view: HostedContainerView { hosted.container }
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  override init() throws {
    hosted = HostedContent(layoutNode: layoutNode)
    try super.init()
  }

  private var needsUpdate = true
  var items: [IosCarouselItem] = [] { didSet { needsUpdate = true } }
  var itemWidth = 186.0 { didSet { needsUpdate = true } }
  var shapeRadius = -1.0 { didSet { needsUpdate = true } }
  var tintColor = -1.0 { didSet { needsUpdate = true } }
  var onItemPress: (any Callback<(Double), Void>)?

  func afterUpdate() throws {
    guard needsUpdate else { return }
    needsUpdate = false
    let fallback = themeTint(tintColor).map { SwiftUI.Color(uiColor: $0) } ?? .accentColor
    hosted.host(CarouselTiles(
      items: items,
      itemWidth: itemWidth,
      radius: shapeRadius >= 0 ? shapeRadius : 24,
      fallback: fallback,
      onPress: { [weak self] index in report { try self?.onItemPress?.callSync(Double(index)) } }
    ))
  }
}

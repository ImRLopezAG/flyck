internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

/// An SF Symbol in a UIImageView, tinted with the theme.
final class HybridControlIcon: HybridControlIconSpec {
  typealias AllowedChildrenType = Never

  let layoutNode = LayoutNode()
  private let hosted: HostedContent
  private let image = UIImageView()
  var view: HostedContainerView { hosted.container }
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  override init() throws {
    hosted = HostedContent(layoutNode: layoutNode)
    try super.init()
    image.contentMode = .scaleAspectFit
    image.isAccessibilityElement = true
    hosted.host(image)
  }

  private var needsUpdate = true
  var name = "" { didSet { needsUpdate = true } }
  var size = 24.0 { didSet { needsUpdate = true } }
  var tintColor = -1.0 { didSet { needsUpdate = true } }
  var accessibilityLabel = "" { didSet { needsUpdate = true } }

  func afterUpdate() throws {
    guard needsUpdate else { return }
    needsUpdate = false
    image.image = UIImage(systemName: name, withConfiguration: UIImage.SymbolConfiguration(pointSize: size))
    image.tintColor = themeTint(tintColor) ?? .label
    // A glyph without a label is decoration; the text beside it says what it means.
    image.isAccessibilityElement = !accessibilityLabel.isEmpty
    image.accessibilityLabel = accessibilityLabel.isEmpty ? nil : accessibilityLabel
    hosted.invalidate()
  }
}

/// A paging UIScrollView whose content is its children, which Yoga lays side by side.
final class PagerScrollView: UIScrollView {
  override func layoutSubviews() {
    super.layoutSubviews()
    let width = subviews.filter { !($0 is UIImageView) }.map(\.frame.maxX).max() ?? 0
    let size = CGSize(width: max(width, bounds.width), height: bounds.height)
    if contentSize != size { contentSize = size }
  }
}

/// Pages its children like a paged TabView and reports the page a swipe settles on.
final class HybridControlPager: HybridControlPagerSpec {
  typealias AllowedChildrenType = any View

  let view = PagerScrollView()
  let layoutNode = LayoutNode()
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []
  private let delegate = PagerDelegate()
  private var shownPage = 0

  override init() throws {
    try super.init()
    view.isPagingEnabled = true
    view.showsHorizontalScrollIndicator = false
    view.alwaysBounceVertical = false
    view.contentInsetAdjustmentBehavior = .never
    view.clipsToBounds = true
    delegate.owner = self
    view.delegate = delegate
  }

  var index = 0.0 {
    didSet {
      let page = Int(index)
      guard page != shownPage else { return }
      shownPage = page
      view.setContentOffset(CGPoint(x: CGFloat(page) * view.bounds.width, y: 0), animated: true)
    }
  }
  var onIndexChange: (any Callback<(Double), Void>)?

  fileprivate func settled() {
    guard view.bounds.width > 0 else { return }
    let page = Int((view.contentOffset.x / view.bounds.width).rounded())
    guard page != shownPage else { return }
    shownPage = page
    report { try onIndexChange?.callSync(Double(page)) }
  }
}

/// The pager's delegate; UIKit needs an NSObject, which a hybrid object cannot be.
private final class PagerDelegate: NSObject, UIScrollViewDelegate {
  weak var owner: HybridControlPager?

  func scrollViewDidEndDecelerating(_ scrollView: UIScrollView) { owner?.settled() }

  func scrollViewDidEndDragging(_ scrollView: UIScrollView, willDecelerate decelerate: Bool) {
    if !decelerate { owner?.settled() }
  }
}

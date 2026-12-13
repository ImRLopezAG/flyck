internal import NitroLayout
internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

// flyck's list: a temporary replacement for NitroUI's iOS ListView (nitro-ui-renderer 0.6.0) with
// the same API, driven by NitroUI's JavaScript List. It adds three behaviours, marked [1] [2] [3]:
//
// [1] Exact sizes. When every item declares its scroll-axis size, the flow layout takes each
//     item's size from the delegate and estimates nothing, so the content size is right from the
//     first layout and nothing moves as unseen rows scroll in.
// [2] Reading position. In a vertical list with no anchor, the topmost visible row that survives
//     an update stays where it is on screen when rows are inserted or removed above it.
// [3] Finger first. An anchor requested while a finger is on the list is dropped.
// [4] No fade for rows added while the list follows an anchor (see apply), as on Android.
// [5] Momentum through a late page: a fling that reaches the loaded edge before the next page
//     arrives keeps its speed through the prepend instead of stopping dead (see restore).
// [6] Rows rebind only when their content changes, not when their index does: a page of older
//     rows shifts every index, and rebinding re-rendered every visible row.
// [8] Exact layout without per-item queries. With declared sizes the list uses its own layout:
//     prefix sums recomputed only from the first changed row and binary search for the visible
//     range. UICollectionViewFlowLayout asked the delegate for every item's size on each update,
//     so an append to a 10,000-row chat cost a full pass over the rows.
// [9] Incremental updates. A snapshot is compared with the current rows by common prefix and
//     suffix, and applied as one batch of inserts and deletes (rows moved in between reload the
//     data). The diffable data source hashed every identifier of the 10,000 rows on each update.
// [13] Rows inserted above the reading position: it is placed inside the batch update, so UIKit
//     binds no rows at the offset the insert would have shown for one pass (see apply).
// [14] An anchored first snapshot is laid out at its anchor, not at the top first (see apply).
// [7] Sticky rows (section headers): the current one is rendered into an overlay cell above the
//     list and pushed out by the next, all on the main thread with no JavaScript per frame.
//
// Remove it once NitroUI ships these (see docs/upstream/nitro-ui-list.md).

/// Calls a JavaScript callback from a UIKit event, reporting what it throws.
private func report(_ call: () throws -> Void) {
  do { try call() } catch { UIErrorHandler.report(error) }
}

// MARK: - Cells

/// The view a cell's React content renders into. Reports size changes, for self-sizing rows.
final class FlyckListCellContentView: UIView {
  weak var cell: FlyckListCell?

  override var bounds: CGRect {
    didSet {
      if bounds.size != oldValue.size { cell?.contentResized(from: oldValue.size, to: bounds.size) }
    }
  }
}

/// The Nitro view JavaScript renders a row into: a portal root owned by one recycled cell.
final class HybridFlyckListCellView: HybridFlyckListCellViewSpec {
  typealias AllowedChildrenType = any NitroUIRenderer.View

  let view: UIView
  let layoutNode = LayoutNode()
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  init(content: FlyckListCellContentView) {
    view = content
    // The generated initializer does nothing that can fail.
    try! super.init()
  }
}

/// A portal can follow the same row to another index. React resolves its index by id [6].
/// Removing rows may release portals, even if a later snapshot reuses an id and version.
struct FlyckListBinding: Equatable {
  let item: FlyckListItem
  let width: CGFloat?
  let height: CGFloat?
  let horizontal: Bool
  let epoch: Int
}

final class FlyckListCell: UICollectionViewCell {
  private(set) var content = FlyckListCellContentView()
  private(set) var container: HybridFlyckListCellView
  var cellId: Double?
  var binding: FlyckListBinding?
  weak var list: FlyckCollectionView?

  override init(frame: CGRect) {
    container = HybridFlyckListCellView(content: content)
    super.init(frame: frame)
    content.cell = self
    contentView.addSubview(content)
  }

  required init?(coder: NSCoder) {
    fatalError("init(coder:) has not been implemented")
  }

  /// [16] Takes a prewarmed root, its React content already rendered, in place of this new cell's empty one.
  func adopt(_ spare: FlyckPrewarmedRoot) {
    content.removeFromSuperview()
    content = spare.content
    container = spare.container
    cellId = spare.cellId
    binding = spare.binding
    content.cell = self
    contentView.addSubview(content)
  }

  /// Fixes the root's size on the axes the list decides; nil leaves the axis to the content.
  func constrain(width: CGFloat?, height: CGFloat?) {
    FlyckListCell.constrain(container: container, content: content, width: width, height: height)
  }

  static func constrain(container: HybridFlyckListCellView, content: UIView, width: CGFloat?, height: CGFloat?) {
    let node = container.layoutNode.ref
    NLSetWidth(node, width.map { Float($0) } ?? .nan, NLPoint)
    NLSetHeight(node, height.map { Float($0) } ?? .nan, NLPoint)
    var size = content.bounds.size
    if let width { size.width = width }
    if let height { size.height = height }
    content.frame = CGRect(origin: .zero, size: size)
  }

  override func preferredLayoutAttributesFitting(
    _ layoutAttributes: UICollectionViewLayoutAttributes
  ) -> UICollectionViewLayoutAttributes {
    let attributes = layoutAttributes.copy() as! UICollectionViewLayoutAttributes
    var size = content.bounds.size
    // A horizontal list gives every cell the full height, so short content still gets its own column.
    if let list, list.isHorizontal { size.height = list.crossAxisSize }
    attributes.size = size
    return attributes
  }

  func contentResized(from old: CGSize, to new: CGSize) {
    list?.cellContentResized(self, from: old, to: new)
  }
}

/// [16] A cell root rendered ahead for a row type that has no cell yet, waiting for its first cell.
struct FlyckPrewarmedRoot {
  var binding: FlyckListBinding?
  let cellId: Double
  let content: FlyckListCellContentView
  let container: HybridFlyckListCellView
}

// MARK: - Collection view

/// [8] The layout for lists whose items all declare their scroll-axis size.
final class FlyckFixedLayout: UICollectionViewLayout {
  var horizontal = false
  var padding = UIEdgeInsets.zero
  var crossAxisSize: CGFloat = 0
  /// Scroll-axis sizes, one per item, and the leading edge of each (one extra: the total).
  private(set) var sizes: [CGFloat] = []
  private var starts: [CGFloat] = [0]
  /// Starts are valid below this index.
  private var validCount = 0

  /// New sizes; starts are recomputed from the first index whose size changed.
  func update(sizes next: [CGFloat], from changed: Int) {
    sizes = next
    validCount = min(validCount, changed, next.count)
    if starts.count > next.count + 1 { starts.removeLast(starts.count - next.count - 1) }
  }

  /// [12] Replaces the sizes in `range` and sets single changed ones, without rebuilding the array:
  /// a message appended to 10,000 rows used to map all 10,000 sizes again.
  func replace(_ range: Range<Int>, with inserted: [CGFloat], changed: [(Int, CGFloat)], from first: Int) {
    sizes.replaceSubrange(range, with: inserted)
    for (index, size) in changed { sizes[index] = size }
    validCount = min(validCount, first, sizes.count)
    if starts.count > sizes.count + 1 { starts.removeLast(starts.count - sizes.count - 1) }
  }

  private func ensureStarts() {
    guard validCount < sizes.count || starts.count != sizes.count + 1 else { return }
    if starts.count < sizes.count + 1 {
      starts.reserveCapacity(sizes.count + 1)
      while starts.count < sizes.count + 1 { starts.append(0) }
    }
    var at = validCount == 0 ? 0 : starts[validCount]
    for index in validCount..<sizes.count {
      starts[index] = at
      at += sizes[index]
    }
    starts[sizes.count] = at
    validCount = sizes.count
  }

  override func prepare() {
    super.prepare()
    ensureStarts()
  }

  override var collectionViewContentSize: CGSize {
    ensureStarts()
    let total = starts[sizes.count]
    return horizontal
      ? CGSize(width: padding.left + total + padding.right, height: (collectionView?.bounds.height ?? 0))
      : CGSize(width: (collectionView?.bounds.width ?? 0), height: padding.top + total + padding.bottom)
  }

  func frame(at index: Int) -> CGRect {
    ensureStarts()
    let start = starts[index]
    let size = sizes[index]
    return horizontal
      ? CGRect(x: padding.left + start, y: padding.top, width: size, height: crossAxisSize)
      : CGRect(x: padding.left, y: padding.top + start, width: crossAxisSize, height: size)
  }

  private func attributes(at index: Int) -> UICollectionViewLayoutAttributes {
    let attributes = UICollectionViewLayoutAttributes(forCellWith: IndexPath(item: index, section: 0))
    attributes.frame = frame(at: index)
    return attributes
  }

  /// The first item whose trailing edge passes `offset` (in content, padding excluded).
  private func firstIndex(after offset: CGFloat) -> Int {
    var low = 0
    var high = sizes.count
    while low < high {
      let mid = (low + high) / 2
      if starts[mid + 1] <= offset { low = mid + 1 } else { high = mid }
    }
    return low
  }

  override func layoutAttributesForElements(in rect: CGRect) -> [UICollectionViewLayoutAttributes]? {
    ensureStarts()
    guard !sizes.isEmpty else { return [] }
    let lead = horizontal ? rect.minX - padding.left : rect.minY - padding.top
    let trail = horizontal ? rect.maxX - padding.left : rect.maxY - padding.top
    var result: [UICollectionViewLayoutAttributes] = []
    var index = firstIndex(after: lead)
    while index < sizes.count, starts[index] < trail {
      result.append(attributes(at: index))
      index += 1
    }
    return result
  }

  override func layoutAttributesForItem(at indexPath: IndexPath) -> UICollectionViewLayoutAttributes? {
    guard indexPath.item >= 0, indexPath.item < sizes.count else { return nil }
    return attributes(at: indexPath.item)
  }

  override func shouldInvalidateLayout(forBoundsChange newBounds: CGRect) -> Bool {
    guard let collectionView else { return false }
    return horizontal ? newBounds.height != collectionView.bounds.height : newBounds.width != collectionView.bounds.width
  }
}

typealias FlyckCellRenderer = any Callback<(Double, any HybridViewSpec, String, Double), Void>

final class FlyckCollectionView: UICollectionView, UICollectionViewDelegateFlowLayout, UICollectionViewDataSource {
  private let flow: UICollectionViewFlowLayout
  /// [8] Used instead of `flow` while every item declares its size.
  private let fixed = FlyckFixedLayout()
  /// [9] The rows UIKit shows, in order.
  private var items: [FlyckListItem] = []
  var rows: [FlyckListItem] { items }
  /// Index of each row's id, built when first needed after a change.
  private var lookup: [String: Int]?
  private var renderer: FlyckCellRenderer?
  /// [16] Cells to prepare ahead per row type; see `prewarmStep`.
  var prewarmPerType = 1 {
    didSet { schedulePrewarm() }
  }
  /// [16] Roots rendered ahead, by row type, and the cells (with roots) created per type.
  private var spares: [String: [FlyckPrewarmedRoot]] = [:]
  private var createdByType: [String: Int] = [:]
  private var prewarmQueued = false
  private var prewarmRetries = 0
  private var onApplied: (any Callback<(), Void>)?
  private var generation = 0
  private var bindEpoch = 0
  private var registered: Set<String> = []
  private var nextCellId = 0.0
  private weak var bindingCell: FlyckListCell?
  private var invalidationScheduled = false
  private var anchorId: String?
  private var anchorAlignment: CGFloat = 0
  private var estimate: CGFloat = 44
  /// [1] Every item declares its scroll-axis size.
  private var declaredSizes = false
  /// For device tests, which cannot put a finger on the screen.
  var simulatedTouch: Bool?
  private(set) var crossAxisSize: CGFloat = 0
  var onScroll: (any Callback<FlyckListScrollEvent, Void>)? {
    didSet {
      reported = nil
      // A ref or listener can attach after the initial layout, while the list is stationary.
      if onScroll != nil && !bounds.isEmpty { setNeedsLayout() }
    }
  }

  init() {
    let layout = UICollectionViewFlowLayout()
    layout.minimumLineSpacing = 0
    layout.minimumInteritemSpacing = 0
    flow = layout
    super.init(frame: .zero, collectionViewLayout: layout)
    backgroundColor = .clear
    contentInsetAdjustmentBehavior = .never
    delegate = self
    dataSource = self
    // Selector-based: NotificationCenter drops the registration when the list is deallocated.
    NotificationCenter.default.addObserver(
      self, selector: #selector(memoryWarning), name: UIApplication.didReceiveMemoryWarningNotification, object: nil
    )
  }

  // MARK: Pressure [17]

  // [17] Work ahead of the screen gives way under pressure. The JavaScript frame scheduler sets
  // `renderAheadScale` from missed frames, slow binds and memory warnings (0 to 1): below 1 the list
  // keeps at most one prewarmed root per type, at 0 none. A memory warning releases the prewarmed
  // roots at once (their React content too), pauses prewarming for a while and tells JavaScript,
  // which lowers the scale and trims its image cache.

  /// Prewarming waits until then after a memory warning, in `CACurrentMediaTime` seconds.
  private var prewarmPausedUntil: CFTimeInterval = 0
  private static let memoryPause: CFTimeInterval = 5
  var onMemoryPressure: (any Callback<Double, Void>)?

  var renderAheadScale: Double = 1 {
    didSet {
      if renderAheadScale <= 0 { releaseSpares(keeping: 0) } else if renderAheadScale < 1 { releaseSpares(keeping: 1) }
      if renderAheadScale > oldValue { schedulePrewarm() }
    }
  }

  /// Prewarmed roots wanted per type now: `prewarmPerType`, capped while under pressure.
  private var prewarmTarget: Int {
    if renderAheadScale <= 0 || CACurrentMediaTime() < prewarmPausedUntil { return 0 }
    return renderAheadScale < 1 ? min(prewarmPerType, 1) : prewarmPerType
  }

  @objc func memoryWarning() {
    prewarmPausedUntil = CACurrentMediaTime() + Self.memoryPause
    releaseSpares(keeping: 0)
    do {
      try onMemoryPressure?.callSync(2)
    } catch {
      UIErrorHandler.report(error)
    }
  }

  /// Releases prewarmed roots beyond `keeping` per type, and their React content.
  private func releaseSpares(keeping: Int) {
    guard !spares.isEmpty else { return }
    for (type, roots) in spares where roots.count > keeping {
      let released = roots[keeping...]
      spares[type] = Array(roots[..<keeping])
      createdByType[type] = max(0, (createdByType[type] ?? 0) - released.count)
      // index -1: the JavaScript List's signal to release the cell (patches/nitro-ui-renderer).
      guard let renderer else { continue }
      for spare in released {
        do {
          try renderer.callSync((spare.cellId, spare.container, "", -1))
        } catch {
          UIErrorHandler.report(error)
        }
      }
    }
  }

  // MARK: Rows [9]

  func index(of id: String) -> Int? {
    // A pinned chat anchors its last row: answer that without building the lookup.
    if let last = items.last, last.id == id { return items.count - 1 }
    // [12] Rows looked up lately (the anchor, the reading position), moved by each change: a chat
    // anchored to the row that was last before a message arrived found it without a pass over
    // every row.
    if let hint = recent[id], hint < items.count, items[hint].id == id { return hint }
    if lookup == nil {
      var map: [String: Int] = [:]
      map.reserveCapacity(items.count)
      for (index, item) in items.enumerated() { map[item.id] = index }
      lookup = map
    }
    let found = lookup?[id]
    if let found {
      if recent.count >= 8 { recent.removeAll(keepingCapacity: true) }
      recent[id] = found
    }
    return found
  }

  /// [12] Indices of a few rows looked up lately, kept valid across changes by ``shiftRecent``.
  private var recent: [String: Int] = [:]

  /// Moves the recent indices past a change of `removed` rows at `prefix` into `inserted` rows.
  private func shiftRecent(prefix: Int, removed: Int, inserted: Int) {
    guard !recent.isEmpty else { return }
    for (id, index) in recent {
      if index < prefix { continue }
      if index < prefix + removed { recent[id] = nil } else { recent[id] = index - removed + inserted }
    }
  }

  private func path(of id: String) -> IndexPath? {
    index(of: id).map { IndexPath(item: $0, section: 0) }
  }

  private func itemFrame(at indexPath: IndexPath) -> CGRect? {
    collectionViewLayout.layoutAttributesForItem(at: indexPath)?.frame
  }

  /// [13] The offset is being set inside a batch update, before UIKit has laid it out.
  private var placingReadingPosition = false

  /// The section insets of whichever layout is in use.
  private var padding = UIEdgeInsets.zero

  required init?(coder: NSCoder) {
    fatalError("init(coder:) has not been implemented")
  }

  var isHorizontal: Bool { flow.scrollDirection == .horizontal }
  private var fingerDown: Bool { simulatedTouch ?? isTracking }

  func setHorizontal(_ horizontal: Bool) {
    flow.scrollDirection = horizontal ? .horizontal : .vertical
    fixed.horizontal = horizontal
  }

  // MARK: Anchor

  func setAnchor(_ id: String?, alignment: CGFloat) {
    anchorAlignment = alignment
    // [3] The finger owns the offset: dragging cancels the anchor, and an anchor asked for while a
    // finger is down (a chat message arriving as a drag starts) would pin the rows back under it.
    anchorId = fingerDown ? nil : id
    setNeedsLayout()
  }

  func scrollViewDidEndDragging(_ scrollView: UIScrollView, willDecelerate decelerate: Bool) {
    if !decelerate { schedulePrewarm() }
  }

  func scrollViewDidEndDecelerating(_ scrollView: UIScrollView) {
    schedulePrewarm()
  }

  func scrollViewWillBeginDragging(_ scrollView: UIScrollView) {
    anchorId = nil
    stopMomentum()
  }

  func scrollViewShouldScrollToTop(_ scrollView: UIScrollView) -> Bool {
    anchorId = nil
    return true
  }

  func scrollViewDidScroll(_ scrollView: UIScrollView) {
    // [13] Moved inside a batch update: report once the update has laid out.
    if placingReadingPosition { return }
    sampleVelocity()
    reportScroll()
    updateSticky()
  }

  // MARK: Sticky rows [7]

  private var stickyIds: [String] = []
  private let stickyContent = FlyckListCellContentView()
  private lazy var stickyContainer = HybridFlyckListCellView(content: stickyContent)
  /// The item the overlay shows, and the version it was rendered at.
  private var stickyShown: FlyckListItem?
  /// The overlay's cell id for the JavaScript renderer; never a real cell's.
  private let stickyCellId = -1.0

  func setStickyIds(_ ids: [String]) {
    stickyIds = ids
    stickyShown = nil
    updateSticky()
  }

  /// The last sticky row whose top has scrolled to or above the viewport's top, by binary search
  /// over the sticky rows in list order.
  private func currentSticky(at top: CGFloat) -> (index: Int, frame: CGRect)? {
    var low = 0
    var high = stickyIds.count - 1
    var found: (Int, CGRect)?
    while low <= high {
      let mid = (low + high) / 2
      guard let path = path(of: stickyIds[mid]), let frame = itemFrame(at: path) else { return found }
      if frame.minY <= top {
        found = (mid, frame)
        low = mid + 1
      } else {
        high = mid - 1
      }
    }
    return found
  }

  private func updateSticky() {
    guard !stickyIds.isEmpty, !isHorizontal, let host = superview, bounds.height > 0,
          let (position, frame) = currentSticky(at: contentOffset.y), frame.minY < contentOffset.y,
          let itemIndex = index(of: stickyIds[position]) else {
      stickyContent.isHidden = true
      return
    }
    var top: CGFloat = 0
    if position + 1 < stickyIds.count, let path = path(of: stickyIds[position + 1]),
       let next = itemFrame(at: path) {
      top = min(0, next.minY - contentOffset.y - frame.height)
    }
    if stickyContent.superview !== host { host.addSubview(stickyContent) }
    stickyContent.isHidden = false
    let target = CGRect(x: self.frame.minX + frame.minX, y: self.frame.minY + top, width: frame.width, height: frame.height)
    if stickyContent.frame != target {
      let node = stickyContainer.layoutNode.ref
      NLSetWidth(node, Float(frame.width), NLPoint)
      NLSetHeight(node, Float(frame.height), NLPoint)
      stickyContent.frame = target
    }
    let item = items[itemIndex]
    guard stickyShown != item, let renderer else { return }
    stickyShown = item
    do {
      try renderer.callSync((stickyCellId, stickyContainer, item.id, Double(itemIndex)))
    } catch {
      UIErrorHandler.report(error)
    }
  }

  /// The content size reported last, so a size change alone (rows added, a page prepended) also
  /// reaches JavaScript: end-reached checks and maintainScrollAtEnd need it without a scroll.
  private var reportedContentSize = CGSize(width: -1, height: -1)

  override var contentSize: CGSize {
    didSet {
      guard contentSize != reportedContentSize else { return }
      reportScroll()
    }
  }

  /// The last event sent, so layout passes that change nothing send nothing.
  private struct ScrollMetrics: Equatable {
    let offset: CGPoint
    let content: CGSize
    let viewport: CGSize
    let first: Int
    let last: Int
  }
  private var reported: ScrollMetrics?

  func reportScroll() {
    guard let onScroll else { return }
    reportedContentSize = contentSize
    var first = -1
    var last = -1
    for indexPath in indexPathsForVisibleItems {
      guard let frame = itemFrame(at: indexPath), frame.intersects(bounds) else { continue }
      let index = indexPath.item
      if first < 0 || index < first { first = index }
      if index > last { last = index }
    }
    let values = ScrollMetrics(offset: contentOffset, content: contentSize, viewport: bounds.size, first: first, last: last)
    guard values != reported else { return }
    reported = values
    do {
      try onScroll.callSync(FlyckListScrollEvent(
        contentOffset: FlyckListPoint(x: Double(values.offset.x), y: Double(values.offset.y)),
        contentSize: FlyckListSize(width: Double(values.content.width), height: Double(values.content.height)),
        layoutMeasurement: FlyckListSize(width: Double(values.viewport.width), height: Double(values.viewport.height)),
        firstVisibleIndex: Double(first), lastVisibleIndex: Double(last)))
    } catch {
      UIErrorHandler.report(error)
    }
  }

  /// Scrolls to a scroll-axis offset, clamped to the content. Programmatic, so it ends the anchor.
  func scroll(to offset: CGFloat, animated: Bool) {
    anchorId = nil
    stopMomentum()
    layoutIfNeeded()
    let inset = adjustedContentInset
    if isHorizontal {
      let limit = max(-inset.left, contentSize.width + inset.right - bounds.width)
      setContentOffset(CGPoint(x: min(limit, max(-inset.left, offset)), y: contentOffset.y), animated: animated)
    } else {
      let limit = max(-inset.top, contentSize.height + inset.bottom - bounds.height)
      setContentOffset(CGPoint(x: contentOffset.x, y: min(limit, max(-inset.top, offset))), animated: animated)
    }
  }

  // Rows can change size after a snapshot has applied. Aligning after UIKit lays out the cells
  // keeps the anchor in place through those changes too.
  override func layoutSubviews() {
    super.layoutSubviews()
    // Cells appear in layout passes, not only on scroll: report the visible range they make.
    defer {
      reportScroll()
      updateSticky()
    }
    guard let offset = anchoredOffset(contentSize: contentSize) else { return }
    let current = isHorizontal ? contentOffset.x : contentOffset.y
    guard abs(offset - current) >= 1 / traitCollection.displayScale else { return }
    if isHorizontal { contentOffset.x = offset } else { contentOffset.y = offset }
  }

  /// The scroll-axis offset that aligns the anchored row in a list of `contentSize`, clamped to
  /// the content; nil when there is no anchor to align.
  private func anchoredOffset(contentSize: CGSize) -> CGFloat? {
    guard let anchorId, !fingerDown, bounds.width > 0, bounds.height > 0,
          let indexPath = path(of: anchorId),
          let frame = itemFrame(at: indexPath) else { return nil }
    let padding = self.padding
    let target: CGFloat
    let limit: CGFloat
    if isHorizontal {
      let slack = (bounds.width - padding.left - padding.right - frame.width) * anchorAlignment
      target = effectiveUserInterfaceLayoutDirection == .rightToLeft
        ? frame.maxX + padding.right - bounds.width + slack
        : frame.minX - padding.left - slack
      limit = max(0, contentSize.width - bounds.width)
    } else {
      let slack = (bounds.height - padding.top - padding.bottom - frame.height) * anchorAlignment
      target = frame.minY - padding.top - slack
      limit = max(0, contentSize.height - bounds.height)
    }
    return min(limit, max(0, target))
  }

  // MARK: Sizes

  /// [1] A declared size, or the estimate (only consulted while every item declares one).
  func collectionView(
    _ collectionView: UICollectionView,
    layout collectionViewLayout: UICollectionViewLayout,
    sizeForItemAt indexPath: IndexPath
  ) -> CGSize {
    let item = indexPath.item < items.count ? items[indexPath.item] : nil
    let width = item?.width.map { CGFloat($0) }
    let height = item?.height.map { CGFloat($0) }
    return isHorizontal
      ? CGSize(width: width ?? estimate, height: height ?? crossAxisSize)
      : CGSize(width: width ?? crossAxisSize, height: height ?? estimate)
  }

  private var estimatedSize: CGSize {
    isHorizontal ? CGSize(width: estimate, height: crossAxisSize) : CGSize(width: crossAxisSize, height: estimate)
  }

  /// Applies the frame, estimate and padding; returns whether the cross axis changed.
  func update(frame: CGRect, estimatedItemSize: Double, padding: UIEdgeInsets) -> Bool {
    let available = isHorizontal ? frame.height - padding.top - padding.bottom : frame.width - padding.left - padding.right
    let cross = max(0, available)
    let crossChanged = cross != crossAxisSize
    crossAxisSize = cross
    if self.padding != padding {
      self.padding = padding
      flow.sectionInset = padding
      fixed.padding = padding
      fixed.invalidateLayout()
    }
    fixed.crossAxisSize = cross
    estimate = CGFloat(estimatedItemSize)
    let wanted = declaredSizes ? .zero : estimatedSize
    if flow.estimatedItemSize != wanted { flow.estimatedItemSize = wanted }
    self.frame = frame
    return crossChanged
  }

  func cellContentResized(_ cell: FlyckListCell, from old: CGSize, to new: CGSize) {
    // [1] Declared sizes do not follow content; neither does a cell that is being bound.
    guard !declaredSizes, bindingCell !== cell else { return }
    let mainAxisChanged = isHorizontal ? old.width != new.width : old.height != new.height
    guard mainAxisChanged, !invalidationScheduled else { return }
    invalidationScheduled = true
    // UIKit resizes cells once React's commit has given them their new bounds.
    DispatchQueue.main.async { [weak self] in
      guard let self else { return }
      invalidationScheduled = false
      flow.invalidateLayout()
    }
  }

  // MARK: Reading position [2]

  private struct ReadingPosition {
    let id: String
    /// The row's index before the update.
    let index: Int
    /// How far below the viewport's top edge the row starts.
    let offset: CGFloat
    /// The list had overshot an edge and was bouncing back when the update came.
    let bouncing: Bool
  }

  private var verticalRange: ClosedRange<CGFloat> {
    let top = -adjustedContentInset.top
    return top...max(top, contentSize.height + adjustedContentInset.bottom - bounds.height)
  }

  private func readingPosition(keeping target: Set<String>) -> ReadingPosition? {
    // An anchored list is placed by its anchor.
    guard anchorId == nil, !isHorizontal, bounds.height > 0 else { return nil }
    let top = contentOffset.y
    let atEdge = momentum == nil && edgeCrossing != nil && top <= verticalRange.lowerBound + 1
    let bouncing = (isDecelerating && !verticalRange.contains(top)) || (atEdge && !fingerDown)
    // indexPathsForVisibleItems is unordered.
    for indexPath in indexPathsForVisibleItems.sorted() {
      guard indexPath.item < items.count, target.contains(items[indexPath.item].id),
            let frame = itemFrame(at: indexPath), frame.maxY > top else { continue }
      let id = items[indexPath.item].id
      return ReadingPosition(id: id, index: indexPath.item, offset: frame.minY - top, bouncing: bouncing)
    }
    return nil
  }

  private func restore(_ position: ReadingPosition) {
    guard let indexPath = path(of: position.id), let frame = itemFrame(at: indexPath) else { return }
    // Absolute, not a delta: UIKit may itself have moved or clamped the offset while applying.
    var target = frame.minY - position.offset
    guard abs(target - contentOffset.y) >= 1 / traitCollection.displayScale else { return }
    if position.bouncing {
      // A bounce animates toward the edge it overshot. Moving the rows under it lets it sweep from
      // the new offset back to that edge, through every row just inserted: in a fast fling to the
      // top of a loaded page, thousands of rows in a few frames. Stop it and settle inside the
      // bounds. Within the bounds, deceleration carries on from the new offset at the same speed.
      //
      // [5] Stopping it dead was a jolt of its own: a fling faster than paging reaches the loaded
      // edge, rubber-bands, and the page that lands a few frames later froze the list mid-bounce.
      // The speed the list had as it crossed the edge carries on from the new offset instead, so
      // the reader sees one continuous fling through the page.
      let carried = edgeCrossing.flatMap { CACurrentMediaTime() - $0.time < 0.6 ? $0.velocity : nil }
      setContentOffset(contentOffset, animated: false)
      let range = verticalRange
      target = min(max(target, range.lowerBound), range.upperBound)
      contentOffset.y = target
      if let carried { startMomentum(velocity: carried) }
      return
    }
    contentOffset.y = target
  }

  // MARK: Momentum [5]

  private var lastSample: (y: CGFloat, time: CFTimeInterval)?
  private var velocity: CGFloat = 0
  /// The speed (points per second, negative toward the top) a deceleration crossed an edge with.
  private var edgeCrossing: (velocity: CGFloat, time: CFTimeInterval)?
  private var momentum: CADisplayLink?
  private var momentumVelocity: CGFloat = 0
  private var momentumTime: CFTimeInterval = 0

  private func sampleVelocity() {
    guard !isHorizontal, momentum == nil else { return }
    let now = CACurrentMediaTime()
    let y = contentOffset.y
    let range = verticalRange
    if let last = lastSample, now > last.time {
      let wasInside = range.contains(last.y)
      if isDecelerating, wasInside, !range.contains(y), velocity != 0 {
        edgeCrossing = (velocity, now)
      }
      if wasInside, range.contains(y) { velocity = (y - last.y) / CGFloat(now - last.time) }
    }
    lastSample = (y, now)
  }

  private func startMomentum(velocity: CGFloat) {
    stopMomentum()
    edgeCrossing = nil
    guard abs(velocity) > 50 else { return }
    momentumVelocity = velocity
    momentumTime = CACurrentMediaTime()
    let link = CADisplayLink(target: self, selector: #selector(stepMomentum(_:)))
    link.add(to: .main, forMode: .common)
    momentum = link
  }

  func stopMomentum() {
    momentum?.invalidate()
    momentum = nil
    lastSample = nil
  }

  /// UIScrollView's normal deceleration: the speed falls by 0.2% each millisecond.
  @objc private func stepMomentum(_ link: CADisplayLink) {
    let now = link.timestamp
    let dt = max(0, now - momentumTime)
    momentumTime = now
    guard !fingerDown else { return stopMomentum() }
    let decay = CGFloat(pow(Double(UIScrollView.DecelerationRate.normal.rawValue), dt * 1000))
    let previous = momentumVelocity
    momentumVelocity *= decay
    let range = verticalRange
    let y = contentOffset.y + (previous + momentumVelocity) / 2 * CGFloat(dt)
    let clamped = min(max(y, range.lowerBound), range.upperBound)
    contentOffset.y = clamped
    if clamped != y {
      // Reached the loaded edge again: a page arriving soon carries the speed on once more.
      let velocity = momentumVelocity
      stopMomentum()
      edgeCrossing = (velocity, now)
    } else if abs(momentumVelocity) < 20 {
      stopMomentum()
    }
  }

  // MARK: Snapshots

  func apply(_ next: [FlyckListItem]?, animated: Bool, renderer: FlyckCellRenderer?,
             onApplied: (any Callback<(), Void>)?, crossChanged: Bool) throws {
    generation += 1
    let current = generation
    let target = next ?? []
    let old = items
    // [9] The changed middle: rows outside the common prefix and suffix.
    let limit = min(old.count, target.count)
    var prefix = 0
    while prefix < limit, old[prefix].id == target[prefix].id { prefix += 1 }
    var suffix = 0
    while suffix < limit - prefix, old[old.count - 1 - suffix].id == target[target.count - 1 - suffix].id { suffix += 1 }
    let removed = prefix..<(old.count - suffix)
    let added = prefix..<(target.count - suffix)
    var addedIds = Set<String>(minimumCapacity: added.count)
    for index in added {
      guard addedIds.insert(target[index].id).inserted else {
        throw RuntimeError("List snapshot contains a duplicate item identifier: \(target[index].id)")
      }
    }
    // A row both removed and added moved: reload instead of a batch.
    var moved = false
    for index in removed where addedIds.contains(old[index].id) {
      moved = true
      break
    }
    var kept: ReadingPosition?
    if next != nil {
      // Rows outside the middle survive; so do middle rows that only moved.
      var survivors = Set<String>(minimumCapacity: 64)
      for indexPath in indexPathsForVisibleItems where indexPath.item < old.count {
        let id = old[indexPath.item].id
        if !removed.contains(indexPath.item) || addedIds.contains(id) { survivors.insert(id) }
      }
      kept = readingPosition(keeping: survivors)
    }
    // [6] Rows that stayed but changed rebind in place; not when only their index changed.
    var reconfigured: [IndexPath] = []
    var firstSizeChange = Int.max
    let sizeOf = { (item: FlyckListItem) -> Double? in self.isHorizontal ? item.width : item.height }
    for index in 0..<prefix where old[index] != target[index] {
      reconfigured.append(IndexPath(item: index, section: 0))
      if sizeOf(old[index]) != sizeOf(target[index]) { firstSizeChange = min(firstSizeChange, index) }
    }
    for offset in 0..<suffix {
      let oldIndex = old.count - 1 - offset
      let newIndex = target.count - 1 - offset
      if old[oldIndex] != target[newIndex] {
        reconfigured.append(IndexPath(item: newIndex, section: 0))
        if sizeOf(old[oldIndex]) != sizeOf(target[newIndex]) { firstSizeChange = min(firstSizeChange, newIndex) }
      }
    }
    if crossChanged { reconfigured = visibleIndexPathsAfter(prefix: prefix, removed: removed, added: added) }
    for item in target[added] where registered.insert(item.type).inserted {
      register(FlyckListCell.self, forCellWithReuseIdentifier: item.type)
    }
    // [1] Declared sizes only when every item has one: a single self-sizing item needs estimates.
    // An empty list keeps the layout it has. [12] When every row applied last declared one, only the
    // new and changed rows need checking.
    let incremental = declaredSizes && !old.isEmpty && fixed.sizes.count == old.count
    let declared = target.isEmpty ? declaredSizes
      : incremental ? target[added].allSatisfy { sizeOf($0) != nil } && reconfigured.allSatisfy { sizeOf(target[$0.item]) != nil }
      : target.allSatisfy { sizeOf($0) != nil }
    self.renderer = next == nil ? nil : renderer
    self.onApplied = next == nil ? nil : onApplied
    // [4] Rows added while the list follows its anchor (a chat pinned to its newest message) appear
    // at once: the anchor's scroll is the motion, and UIKit's fade-in showed each new bubble
    // half transparent. Only the insert fade is skipped; deletes and moves keep their animation.
    let animating = animated && next != nil && !(anchorId != nil && !added.isEmpty) && !moved
    let layoutChanged = declared != declaredSizes
    declaredSizes = declared
    let commit = {
      if !removed.isEmpty { self.bindEpoch += 1 }
      self.items = target
      self.lookup = nil
      self.shiftRecent(prefix: prefix, removed: removed.count, inserted: added.count)
      if declared && incremental && !layoutChanged {
        self.fixed.replace(
          removed, with: target[added].map { CGFloat(sizeOf($0) ?? 0) },
          changed: reconfigured.map { ($0.item, CGFloat(sizeOf(target[$0.item]) ?? 0)) },
          from: min(prefix, firstSizeChange))
        self.fixed.invalidateLayout()
      } else if declared {
        self.fixed.update(sizes: target.map { CGFloat(sizeOf($0) ?? 0) }, from: min(prefix, firstSizeChange))
        if !layoutChanged { self.fixed.invalidateLayout() }
      } else if firstSizeChange != .max {
        self.flow.invalidateLayout()
      }
    }
    if layoutChanged {
      commit()
      // Reload before switching layouts: the new layout must see the new rows.
      reloadData()
      flow.estimatedItemSize = declared ? .zero : estimatedSize
      collectionViewLayout.invalidateLayout()
      setCollectionViewLayout(declared ? fixed : flow, animated: false)
      if crossChanged { flow.invalidateLayout() }
      // [14] An anchored list (a chat opening at its newest message) starts at its anchor. Laid out
      // at offset 0 first, UIKit bound a screenful of the oldest rows (a React render each, 13 in
      // the benchmark's chat) that the anchor then scrolled away from, before the rows shown.
      if declared, kept == nil, let offset = anchoredOffset(contentSize: fixed.collectionViewContentSize) {
        if isHorizontal { contentOffset.x = offset } else { contentOffset.y = offset }
      }
      layoutIfNeeded()
      if let kept { restore(kept) }
      applied(generation: current)
      return
    }
    if crossChanged { flow.invalidateLayout() }
    if moved || window == nil {
      commit()
      reloadData()
      layoutIfNeeded()
      if let kept { restore(kept) }
      applied(generation: current)
      return
    }
    let updates = {
      self.performBatchUpdates({
        commit()
        if !removed.isEmpty { self.deleteItems(at: removed.map { IndexPath(item: $0, section: 0) }) }
        if !added.isEmpty { self.insertItems(at: added.map { IndexPath(item: $0, section: 0) }) }
        if !reconfigured.isEmpty { self.reconfigureItems(at: reconfigured) }
        // [13] Rows inserted or removed above the reading position: place it before UIKit lays out
        // the update. Laid out at the old offset, a page of older rows took the screen for one
        // pass: UIKit bound a screenful of rows that restore() then scrolled away from (a React
        // render each, about 20 ms per page in a chat), and bound the kept rows again after.
        if let kept, !kept.bouncing, declared, !self.isHorizontal {
          let index = kept.index < prefix ? kept.index
            : kept.index >= removed.upperBound ? kept.index - removed.count + added.count : -1
          if index >= 0, index < target.count {
            let offset = self.fixed.frame(at: index).minY - kept.offset
            self.placingReadingPosition = true
            self.contentOffset.y = offset
            self.placingReadingPosition = false
          }
        }
      }, completion: { [weak self] _ in self?.applied(generation: current) })
    }
    if animating { updates() } else { UIView.performWithoutAnimation(updates) }
    layoutIfNeeded()
    if let kept { restore(kept) }
  }

  /// The visible rows' new index paths, for a cross-axis change that rebinds them all.
  private func visibleIndexPathsAfter(prefix: Int, removed: Range<Int>, added: Range<Int>) -> [IndexPath] {
    indexPathsForVisibleItems.compactMap { path in
      if path.item < prefix { return path }
      if path.item >= removed.upperBound { return IndexPath(item: path.item - removed.count + added.count, section: 0) }
      return nil
    }
  }

  func relayout(crossChanged: Bool) {
    if crossChanged {
      for case let cell as FlyckListCell in visibleCells {
        if let path = indexPath(for: cell), path.item < items.count { bind(cell, index: path.item) }
      }
      flow.invalidateLayout()
      fixed.invalidateLayout()
    }
    layoutIfNeeded()
  }

  func disconnect() {
    // JavaScript releases every cell's content when the list disconnects.
    bindEpoch += 1
    spares.removeAll()
    stopMomentum()
    stickyShown = nil
    stickyContent.isHidden = true
    anchorId = nil
    generation += 1
    renderer = nil
    onApplied = nil
  }

  private func applied(generation applied: Int) {
    guard applied == generation else { return }
    let completion = onApplied
    onApplied = nil
    do {
      try completion?.callSync(())
    } catch {
      UIErrorHandler.report(error)
    }
    schedulePrewarm()
  }

  // MARK: Prewarm [16]

  // The first row of a type to appear costs far more than the next ones on iOS: 6-10 ms for the
  // list bench's photo row in a Release build on a simulator, against 0.5-1.5 ms for later rows
  // that also mount into new cells. That is the first use of the row's code and native
  // classes, paid inside the frame that shows it. While the run loop is idle (default mode, so
  // never during a drag or a fling), this renders the nearest offscreen row of each type in the
  // data that has fewer than `prewarmPerType` cells into a spare cell root, one per pass. The first
  // cell UIKit creates for the type adopts it, so that row's bind is an update, or nothing at all
  // when it is the row rendered ahead. Bounded: at most 4 per type and 16 types; 0 turns it off.

  private static let prewarmMaxTypes = 16
  private static let prewarmScan = 300

  func schedulePrewarm() {
    guard !prewarmQueued, prewarmTarget > 0, renderer != nil else { return }
    prewarmQueued = true
    RunLoop.main.perform(inModes: [.default]) { [weak self] in
      guard let self else { return }
      self.prewarmQueued = false
      if self.prewarmStep() { self.schedulePrewarm() }
    }
    // perform(inModes:) does not wake a sleeping run loop: an idle list would wait for the next event.
    CFRunLoopWakeUp(CFRunLoopGetMain())
  }

  /// Renders one root ahead. True when more remain.
  private func prewarmStep() -> Bool {
    let target = prewarmTarget
    guard target > 0, window != nil, onApplied == nil, let renderer, !items.isEmpty else { return false }
    if isTracking || isDecelerating { return false }
    let visible = indexPathsForVisibleItems.map(\.item)
    guard let first = visible.min(), let last = visible.max() else {
      // Not laid out yet: look again shortly, a few times.
      if prewarmRetries < 20 {
        prewarmRetries += 1
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.1) { [weak self] in self?.schedulePrewarm() }
      }
      return false
    }
    var types = Set<String>()
    var nearest: [String: Int] = [:]
    func consider(_ index: Int) {
      let type = items[index].type
      if types.count >= Self.prewarmMaxTypes && !types.contains(type) { return }
      types.insert(type)
      if nearest[type] != nil || (createdByType[type] ?? 0) >= target { return }
      nearest[type] = index
    }
    var below = last + 1
    var above = first - 1
    let end = min(items.count, last + 1 + Self.prewarmScan)
    let start = max(0, first - Self.prewarmScan)
    while below < end || above >= start {
      if below < end { consider(below); below += 1 }
      if above >= start { consider(above); above -= 1 }
    }
    prewarmRetries = 0
    guard let (type, index) = nearest.min(by: { distance($0.value, first, last) < distance($1.value, first, last) })
    else { return false }
    let item = items[index]
    let content = FlyckListCellContentView()
    let container = HybridFlyckListCellView(content: content)
    let width = item.width.map { CGFloat($0) } ?? (isHorizontal ? nil : crossAxisSize)
    let height = item.height.map { CGFloat($0) } ?? (isHorizontal ? crossAxisSize : nil)
    FlyckListCell.constrain(container: container, content: content, width: width, height: height)
    var spare = FlyckPrewarmedRoot(cellId: nextCellId, content: content, container: container)
    let binding = FlyckListBinding(item: item, width: width, height: height, horizontal: isHorizontal, epoch: bindEpoch)
    nextCellId += 1
    createdByType[type, default: 0] += 1
    do {
      try renderer.callSync((spare.cellId, container, item.id, Double(index)))
      spare.binding = binding
    } catch {
      UIErrorHandler.report(error)
    }
    spares[type, default: []].append(spare)
    return nearest.count > 1 || (createdByType[type] ?? 0) < target
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    // The first snapshot can apply before the list is in a window.
    if window != nil { schedulePrewarm() }
  }

  private func distance(_ index: Int, _ first: Int, _ last: Int) -> Int {
    index > last ? index - last : first - index
  }

  func numberOfSections(in collectionView: UICollectionView) -> Int { 1 }

  func collectionView(_ collectionView: UICollectionView, numberOfItemsInSection section: Int) -> Int {
    items.count
  }

  func collectionView(_ collectionView: UICollectionView, cellForItemAt indexPath: IndexPath) -> UICollectionViewCell {
    let item = items[indexPath.item]
    let cell = dequeueReusableCell(withReuseIdentifier: item.type, for: indexPath) as! FlyckListCell
    if cell.cellId == nil {
      if var waiting = spares[item.type], !waiting.isEmpty {
        cell.adopt(waiting.removeLast())
        spares[item.type] = waiting
      } else {
        cell.cellId = nextCellId
        nextCellId += 1
        createdByType[item.type, default: 0] += 1
      }
    }
    cell.list = self
    bind(cell, index: indexPath.item)
    return cell
  }

  private func bind(_ cell: FlyckListCell, index: Int) {
    let item = items[index]
    bindingCell = cell
    defer { bindingCell = nil }
    let width = item.width.map { CGFloat($0) } ?? (isHorizontal ? nil : crossAxisSize)
    let height = item.height.map { CGFloat($0) } ?? (isHorizontal ? crossAxisSize : nil)
    cell.constrain(width: width, height: height)
    guard let renderer, let cellId = cell.cellId else { return }
    // Constrain the root even on a cache hit. UIKit may have resized the cell since its last bind.
    let binding = FlyckListBinding(item: item, width: width, height: height, horizontal: isHorizontal, epoch: bindEpoch)
    guard cell.binding != binding else { return }
    cell.binding = nil
    do {
      try renderer.callSync((cellId, cell.container, item.id, Double(index)))
      cell.binding = binding
    } catch {
      UIErrorHandler.report(error)
    }
  }
}

// MARK: - Nitro view

final class FlyckListHostView: UIView {
  let list = FlyckCollectionView()
  var onLayoutNeeded: (() -> Void)?

  override init(frame: CGRect) {
    super.init(frame: frame)
    addSubview(list)
  }

  required init?(coder: NSCoder) {
    fatalError("init(coder:) has not been implemented")
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    if list.frame != bounds { onLayoutNeeded?() }
  }
}

final class HybridFlyckListView: HybridFlyckListViewSpec {
  typealias AllowedChildrenType = Never

  let view = FlyckListHostView()
  let layoutNode = LayoutNode()
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  private enum Pending {
    case snapshot([FlyckListItem], animated: Bool, renderer: FlyckCellRenderer, onApplied: any Callback<(), Void>)
    case clear
  }

  private var estimatedItemSize = 44.0
  private var padding = UIEdgeInsets.zero
  private var pending: Pending?
  private var onRefresh: (any Callback<(), Void>)?
  private let queueMicrotask: any Callback<any Callback<(), Void>, Void>
  private var scheduled = false
  private lazy var flush: any Callback<(), Void> = .native { [weak self] in self?.applyPending() }

  init(queueMicrotask: any Callback<any Callback<(), Void>, Void>) throws {
    self.queueMicrotask = queueMicrotask
    try super.init()
    view.onLayoutNeeded = { [weak self] in report { try self?.schedule() } }
  }

  var showsVerticalScrollIndicator: Bool {
    get { view.list.showsVerticalScrollIndicator }
    set { view.list.showsVerticalScrollIndicator = newValue }
  }

  var showsHorizontalScrollIndicator: Bool {
    get { view.list.showsHorizontalScrollIndicator }
    set { view.list.showsHorizontalScrollIndicator = newValue }
  }

  var refreshRate: Double {
    Double(view.window?.screen.maximumFramesPerSecond ?? UIScreen.main.maximumFramesPerSecond)
  }

  func setOnScroll(callback: (any Callback<FlyckListScrollEvent, Void>)?) throws {
    view.list.onScroll = callback
  }

  func setHorizontal(horizontal: Bool) throws {
    view.list.setHorizontal(horizontal)
  }

  func setAnchorItemId(id: String?, alignment: Double?) throws {
    view.list.setAnchor(id, alignment: CGFloat(alignment ?? 0))
  }

  func scrollToOffset(offset: Double, animated: Bool) throws {
    guard offset.isFinite else { throw RuntimeError("List scrollToOffset needs a finite offset.") }
    let list = view.list
    list.scroll(to: CGFloat(offset), animated: animated)
  }

  func simulateTouch(touching: Bool) throws {
    view.list.simulatedTouch = touching ? true : nil
  }

  func setRefreshControl(onRefresh: any Callback<(), Void>, refreshing: Bool, offset: Double, tint: Double?) throws {
    let list = view.list
    guard !list.isHorizontal else { return }
    guard offset.isFinite else { throw RuntimeError("List refresh indicator offset must be finite.") }
    self.onRefresh = onRefresh
    let control = list.refreshControl ?? {
      let control = UIRefreshControl()
      control.addAction(UIAction { [weak self] _ in report { try self?.onRefresh?.callSync(()) } }, for: .valueChanged)
      list.alwaysBounceVertical = true
      list.refreshControl = control
      return control
    }()
    control.bounds.origin.y = -offset
    if let tint {
      guard let rgba = UInt32(exactly: tint) else { throw RuntimeError("Invalid refresh indicator color.") }
      control.tintColor = UIColor(rgba: rgba)
    } else {
      control.tintColor = nil
    }
    if refreshing && !control.isRefreshing {
      control.beginRefreshing()
    } else if !refreshing && control.isRefreshing {
      control.endRefreshing()
    }
  }

  func clearRefreshControl() throws {
    onRefresh = nil
    let list = view.list
    guard let control = list.refreshControl else { return }
    control.endRefreshing()
    list.refreshControl = nil
    list.alwaysBounceVertical = false
  }

  func setEstimatedItemSize(size: Double?) throws {
    let estimate = size ?? 44
    guard estimate != estimatedItemSize else { return }
    estimatedItemSize = estimate
    try schedule()
  }

  func setStickyItemIds(ids: [String]) throws {
    view.list.setStickyIds(ids)
  }

  func setContentPadding(padding insets: FlyckListInsets) throws {
    let edges = [insets.top, insets.right, insets.bottom, insets.left]
    guard edges.allSatisfy({ $0.isFinite && $0 >= 0 }) else {
      throw RuntimeError("List contentPadding edges must be finite and non-negative.")
    }
    let next = UIEdgeInsets(top: insets.top, left: insets.left, bottom: insets.bottom, right: insets.right)
    guard next != padding else { return }
    padding = next
    try schedule()
  }

  func applySnapshot(
    items: [FlyckListItem],
    animated: Bool,
    renderer: any Callback<(Double, any HybridViewSpec, String, Double), Void>,
    onApplied: any Callback<(), Void>
  ) throws {
    pending = .snapshot(items, animated: animated, renderer: renderer, onApplied: onApplied)
    try schedule()
  }

  func applySnapshotChanges(
    start: Double,
    deleteCount: Double,
    inserted: [FlyckListItem],
    updatedIndices: [Double],
    updated: [FlyckListItem],
    animated: Bool,
    renderer: any Callback<(Double, any HybridViewSpec, String, Double), Void>,
    onApplied: any Callback<(), Void>
  ) throws {
    // The change applies to the rows applied last; rebuild the full list from them here, so only
    // the changed items crossed from JavaScript.
    var items = view.list.rows
    let from = Int(start)
    let removed = Int(deleteCount)
    guard from >= 0, removed >= 0, from + removed <= items.count else {
      throw RuntimeError("List change is outside the rows.")
    }
    items.replaceSubrange(from..<(from + removed), with: inserted)
    for (slot, index) in updatedIndices.enumerated() { items[Int(index)] = updated[slot] }
    try applySnapshot(items: items, animated: animated, renderer: renderer, onApplied: onApplied)
  }

  func clearDataSource() throws {
    view.list.disconnect()
    pending = .clear
    try schedule()
  }

  func setPrewarmRowsPerType(count: Double) throws {
    view.list.prewarmPerType = max(0, min(4, Int(count)))
  }

  func setRenderAheadScale(scale: Double) throws {
    view.list.renderAheadScale = scale.isFinite ? max(0, min(1, scale)) : 1
  }

  func setOnMemoryPressure(callback: (any Callback<Double, Void>)?) throws {
    view.list.onMemoryPressure = callback
  }

  func setFrame(frame: Frame) throws {
    let base: any NitroUIRenderer.View = self
    try base.setFrame(frame: frame)
    try schedule()
  }

  /// React may still be mounting the list; UIKit could then ask for cells, and so call back into
  /// React, mid-commit. A microtask lets the commit finish first, still within the same frame.
  private func schedule() throws {
    guard !scheduled else { return }
    scheduled = true
    do {
      try queueMicrotask.callSync(flush)
    } catch {
      scheduled = false
      throw error
    }
  }

  private func applyPending() {
    scheduled = false
    let list = view.list
    let crossChanged = list.update(frame: view.bounds, estimatedItemSize: estimatedItemSize, padding: padding)
    let update = pending
    pending = nil
    do {
      switch update {
      case .snapshot(let items, let animated, let renderer, let onApplied):
        try list.apply(items, animated: animated, renderer: renderer, onApplied: onApplied, crossChanged: crossChanged)
      case .clear:
        try list.apply(nil, animated: false, renderer: nil, onApplied: nil, crossChanged: crossChanged)
      case nil:
        list.relayout(crossChanged: crossChanged)
      }
    } catch {
      UIErrorHandler.report(error)
    }
  }
}

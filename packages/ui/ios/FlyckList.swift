internal import NitroLayout
internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

// flyck's list: a temporary replacement for NitroUI's iOS ListView (nitro-ui-renderer 0.4.0) with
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
// [7] Sticky rows (section headers): the current one is rendered into an overlay cell above the
//     list and pushed out by the next, all on the main thread with no JavaScript per frame.
//
// Remove it once NitroUI ships these (see docs/upstream/nitro-ui-list.md).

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

final class FlyckListCell: UICollectionViewCell {
  let content = FlyckListCellContentView()
  let container: HybridFlyckListCellView
  var cellId: Double?
  var itemId: String?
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

  /// Fixes the root's size on the axes the list decides; nil leaves the axis to the content.
  func constrain(width: CGFloat?, height: CGFloat?) {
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

// MARK: - Collection view

struct FlyckListSnapshot {
  let items: [FlyckListItem]
  let byId: [String: FlyckListItem]
  let indices: [String: Int]

  init(_ items: [FlyckListItem]) throws {
    var byId: [String: FlyckListItem] = [:]
    var indices: [String: Int] = [:]
    byId.reserveCapacity(items.count)
    indices.reserveCapacity(items.count)
    for (index, item) in items.enumerated() {
      guard byId.updateValue(item, forKey: item.id) == nil else {
        throw RuntimeError("List snapshot contains a duplicate item identifier: \(item.id)")
      }
      indices[item.id] = index
    }
    self.items = items
    self.byId = byId
    self.indices = indices
  }
}

typealias FlyckCellRenderer = any Callback<(Double, any HybridViewSpec, String, Double), Void>

final class FlyckCollectionView: UICollectionView, UICollectionViewDelegateFlowLayout {
  private let flow: UICollectionViewFlowLayout
  private var source: UICollectionViewDiffableDataSource<Int, String>!
  /// Every item UIKit may still ask for: the target snapshot's, plus outgoing ones while it applies.
  private var known: [String: FlyckListItem] = [:]
  private var indices: [String: Int] = [:]
  private var renderable: Set<String> = []
  private var snapshot: FlyckListSnapshot?
  private var renderer: FlyckCellRenderer?
  private var onApplied: (any Callback<(), Void>)?
  private var generation = 0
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
  var onScroll: (any Callback<FlyckListScrollEvent, Void>)?

  init() {
    let layout = UICollectionViewFlowLayout()
    layout.minimumLineSpacing = 0
    layout.minimumInteritemSpacing = 0
    flow = layout
    super.init(frame: .zero, collectionViewLayout: layout)
    backgroundColor = .clear
    contentInsetAdjustmentBehavior = .never
    delegate = self
    source = UICollectionViewDiffableDataSource(collectionView: self) { [weak self] _, indexPath, id in
      self?.cell(at: indexPath, id: id)
    }
  }

  required init?(coder: NSCoder) {
    fatalError("init(coder:) has not been implemented")
  }

  var isHorizontal: Bool { flow.scrollDirection == .horizontal }
  private var fingerDown: Bool { simulatedTouch ?? isTracking }

  func setHorizontal(_ horizontal: Bool) {
    flow.scrollDirection = horizontal ? .horizontal : .vertical
  }

  // MARK: Anchor

  func setAnchor(_ id: String?, alignment: CGFloat) {
    anchorAlignment = alignment
    // [3] The finger owns the offset: dragging cancels the anchor, and an anchor asked for while a
    // finger is down (a chat message arriving as a drag starts) would pin the rows back under it.
    anchorId = fingerDown ? nil : id
    setNeedsLayout()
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
      guard let path = source.indexPath(for: stickyIds[mid]),
            let frame = flow.layoutAttributesForItem(at: path)?.frame else { return found }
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
          let item = known[stickyIds[position]] else {
      stickyContent.isHidden = true
      return
    }
    var top: CGFloat = 0
    if position + 1 < stickyIds.count, let path = source.indexPath(for: stickyIds[position + 1]),
       let next = flow.layoutAttributesForItem(at: path)?.frame {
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
    guard stickyShown != item, let renderer, let index = indices[item.id] else { return }
    stickyShown = item
    do {
      try renderer.callSync((stickyCellId, stickyContainer, item.id, Double(index)))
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
  private var reported: [Double] = []

  func reportScroll() {
    guard let onScroll else { return }
    reportedContentSize = contentSize
    var first = -1
    var last = -1
    for indexPath in indexPathsForVisibleItems {
      guard let frame = flow.layoutAttributesForItem(at: indexPath)?.frame, frame.intersects(bounds) else { continue }
      let index = indexPath.item
      if first < 0 || index < first { first = index }
      if index > last { last = index }
    }
    let values = [contentOffset.x, contentOffset.y, contentSize.width, contentSize.height,
                  bounds.width, bounds.height, CGFloat(first), CGFloat(last)].map { Double($0) }
    guard values != reported else { return }
    reported = values
    do {
      try onScroll.callSync(FlyckListScrollEvent(
        contentOffset: FlyckListPoint(x: values[0], y: values[1]),
        contentSize: FlyckListSize(width: values[2], height: values[3]),
        layoutMeasurement: FlyckListSize(width: values[4], height: values[5]),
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
    guard let anchorId, !fingerDown, bounds.width > 0, bounds.height > 0,
          let indexPath = source.indexPath(for: anchorId),
          let frame = flow.layoutAttributesForItem(at: indexPath)?.frame else { return }
    let padding = flow.sectionInset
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
    let offset = min(limit, max(0, target))
    let current = isHorizontal ? contentOffset.x : contentOffset.y
    guard abs(offset - current) >= 1 / traitCollection.displayScale else { return }
    if isHorizontal { contentOffset.x = offset } else { contentOffset.y = offset }
  }

  // MARK: Sizes

  /// [1] A declared size, or the estimate (only consulted while every item declares one).
  func collectionView(
    _ collectionView: UICollectionView,
    layout collectionViewLayout: UICollectionViewLayout,
    sizeForItemAt indexPath: IndexPath
  ) -> CGSize {
    let item = source.itemIdentifier(for: indexPath).flatMap { known[$0] }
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
    if flow.sectionInset != padding { flow.sectionInset = padding }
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
    /// How far below the viewport's top edge the row starts.
    let offset: CGFloat
    /// The list had overshot an edge and was bouncing back when the update came.
    let bouncing: Bool
  }

  private var verticalRange: ClosedRange<CGFloat> {
    let top = -adjustedContentInset.top
    return top...max(top, contentSize.height + adjustedContentInset.bottom - bounds.height)
  }

  private func readingPosition(keeping target: FlyckListSnapshot) -> ReadingPosition? {
    // An anchored list is placed by its anchor.
    guard anchorId == nil, !isHorizontal, bounds.height > 0 else { return nil }
    let top = contentOffset.y
    let atEdge = momentum == nil && edgeCrossing != nil && top <= verticalRange.lowerBound + 1
    let bouncing = (isDecelerating && !verticalRange.contains(top)) || (atEdge && !fingerDown)
    // indexPathsForVisibleItems is unordered.
    for indexPath in indexPathsForVisibleItems.sorted() {
      guard let id = source.itemIdentifier(for: indexPath), target.indices[id] != nil,
            let frame = flow.layoutAttributesForItem(at: indexPath)?.frame, frame.maxY > top else { continue }
      return ReadingPosition(id: id, offset: frame.minY - top, bouncing: bouncing)
    }
    return nil
  }

  private func restore(_ position: ReadingPosition) {
    guard let indexPath = source.indexPath(for: position.id),
          let frame = flow.layoutAttributesForItem(at: indexPath)?.frame else { return }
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

  func apply(_ items: [FlyckListItem]?, animated: Bool, renderer: FlyckCellRenderer?,
             onApplied: (any Callback<(), Void>)?, crossChanged: Bool) throws {
    generation += 1
    let current = generation
    var native = NSDiffableDataSourceSnapshot<Int, String>()
    native.appendSections([0])
    var kept: ReadingPosition?
    let retained = Set(source.snapshot().itemIdentifiers)
    if let items {
      let target = try FlyckListSnapshot(items)
      kept = readingPosition(keeping: target)
      var reconfigured: [String] = []
      var sizeChanged = false
      for item in items {
        if registered.insert(item.type).inserted {
          register(FlyckListCell.self, forCellWithReuseIdentifier: item.type)
        }
        if retained.contains(item.id) {
          let old = snapshot?.byId[item.id]
          // [6] Not when only its index changed: renderers look the index up when they need it.
          if crossChanged || old != item {
            reconfigured.append(item.id)
          }
          if let old, old.width != item.width || old.height != item.height { sizeChanged = true }
        }
        known[item.id] = item
        indices[item.id] = target.indices[item.id]
        renderable.insert(item.id)
      }
      // [1] Declared sizes only when every item has one: a single self-sizing item needs estimates.
      let declared = !items.isEmpty && items.allSatisfy { isHorizontal ? $0.width != nil : $0.height != nil }
      if declared != declaredSizes {
        declaredSizes = declared
        flow.estimatedItemSize = declared ? .zero : estimatedSize
      } else if declared && sizeChanged {
        // Reconfiguring a cell does not ask the delegate for its size again.
        flow.invalidateLayout()
      }
      native.appendItems(items.map(\.id))
      native.reconfigureItems(reconfigured)
      snapshot = target
      self.renderer = renderer
      self.onApplied = onApplied
    } else {
      snapshot = nil
      self.renderer = nil
      self.onApplied = nil
      renderable.removeAll()
    }
    if crossChanged { flow.invalidateLayout() }
    // [4] Rows added while the list follows its anchor (a chat pinned to its newest message) appear
    // at once. UICollectionView fades an inserted row in from alpha 0 while the anchor has already
    // scrolled it on screen, so a chat receiving a message a second flashed each new bubble; the
    // anchor's scroll is the motion. Android's FlyckList skips the same fade.
    // Only the insert fade is skipped: an update with no new rows (a delete, a move) keeps its animation.
    let inserts = items?.contains { !retained.contains($0.id) } ?? false
    let animating = animated && items != nil && !(anchorId != nil && inserts)
    source.apply(native, animatingDifferences: animating) { [weak self] in
      self?.applied(generation: current)
    }
    layoutIfNeeded()
    if let kept { restore(kept) }
  }

  func relayout(crossChanged: Bool) {
    if crossChanged {
      for case let cell as FlyckListCell in visibleCells {
        if let id = cell.itemId { bind(cell, id: id) }
      }
      flow.invalidateLayout()
    }
    layoutIfNeeded()
  }

  func disconnect() {
    stopMomentum()
    stickyShown = nil
    stickyContent.isHidden = true
    anchorId = nil
    generation += 1
    renderer = nil
    onApplied = nil
    snapshot = nil
    renderable.removeAll()
  }

  private func applied(generation applied: Int) {
    guard applied == generation else { return }
    if let snapshot {
      known = snapshot.byId
      indices = snapshot.indices
      renderable = Set(snapshot.indices.keys)
    } else {
      known.removeAll()
      indices.removeAll()
    }
    let completion = onApplied
    onApplied = nil
    do {
      try completion?.callSync(())
    } catch {
      UIErrorHandler.report(error)
    }
  }

  private func cell(at indexPath: IndexPath, id: String) -> UICollectionViewCell {
    guard let item = known[id] else { fatalError("List asked for an item outside its snapshot: \(id)") }
    let cell = dequeueReusableCell(withReuseIdentifier: item.type, for: indexPath) as! FlyckListCell
    if cell.cellId == nil {
      cell.cellId = nextCellId
      nextCellId += 1
    }
    cell.itemId = id
    cell.list = self
    bind(cell, id: id)
    return cell
  }

  private func bind(_ cell: FlyckListCell, id: String) {
    guard let item = known[id] else { return }
    bindingCell = cell
    defer { bindingCell = nil }
    let width = item.width.map { CGFloat($0) } ?? (isHorizontal ? nil : crossAxisSize)
    let height = item.height.map { CGFloat($0) } ?? (isHorizontal ? crossAxisSize : nil)
    cell.constrain(width: width, height: height)
    guard renderable.contains(id), let renderer, let cellId = cell.cellId, let index = indices[id] else { return }
    do {
      try renderer.callSync((cellId, cell.container, id, Double(index)))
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

  func clearDataSource() throws {
    view.list.disconnect()
    pending = .clear
    try schedule()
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

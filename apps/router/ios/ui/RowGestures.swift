internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

/// The first pressable row under `view`, which VoiceOver lands on, or `view` itself.
private func accessibilityTarget(_ view: UIView) -> UIView {
  var queue = view.subviews
  while !queue.isEmpty {
    let next = queue.removeFirst()
    if next is RowView { return next }
    queue.append(contentsOf: next.subviews)
  }
  return view
}

/// Gives a row's VoiceOver element custom actions, so menu and swipe actions work without the
/// gesture. A label another owner already added is skipped, so nested owners don't repeat it.
final class RowActionsAccessibility {
  private weak var owner: UIView?
  private weak var target: UIView?
  private var added: [UIAccessibilityCustomAction] = []
  var actions: [(String, () -> Void)] = [] { didSet { apply(force: true) } }

  init(owner: UIView) { self.owner = owner }

  func apply(force: Bool = false) {
    guard let owner else { return }
    let next = accessibilityTarget(owner)
    if !force && next === target { return }
    if let old = target {
      old.accessibilityCustomActions = (old.accessibilityCustomActions ?? []).filter { action in
        !added.contains { $0 === action }
      }
    }
    target = next
    let existing = Set((next.accessibilityCustomActions ?? []).map(\.name))
    added = actions.filter { !existing.contains($0.0) }.map { name, run in
      UIAccessibilityCustomAction(name: name) { _ in
        run()
        return true
      }
    }
    next.accessibilityCustomActions = (next.accessibilityCustomActions ?? []) + added
  }
}

/// A view that keeps its row's accessibility actions on the row it hosts.
final class AccessibleActionsView: UIView {
  lazy var accessibility = RowActionsAccessibility(owner: self)

  override func layoutSubviews() {
    super.layoutSubviews()
    accessibility.apply()
  }
}

/// A row whose children slide aside on a swipe, revealing capsule buttons behind either edge.
final class SwipeRowView: UIView {
  let leadingView = UIStackView()
  let trailingView = UIStackView()
  lazy var accessibility = RowActionsAccessibility(owner: self)
  /// Positive when the leading side is shown, negative for the trailing side.
  var offset: CGFloat = 0 { didSet { slide() } }
  /// Set while a full swipe would run the side's first action.
  var armed = false

  override init(frame: CGRect) {
    super.init(frame: frame)
    clipsToBounds = true
    for stack in [leadingView, trailingView] {
      stack.axis = .horizontal
      stack.distribution = .fillEqually
      stack.spacing = SwipeRowView.spacing
      stack.isLayoutMarginsRelativeArrangement = true
      stack.directionalLayoutMargins = NSDirectionalEdgeInsets(
        top: SwipeRowView.inset, leading: SwipeRowView.spacing, bottom: SwipeRowView.inset, trailing: SwipeRowView.spacing)
      addSubview(stack)
    }
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }

  static let buttonWidth: CGFloat = 64
  static let spacing: CGFloat = 8
  static let inset: CGFloat = 6

  func revealWidth(_ stack: UIStackView) -> CGFloat {
    let count = CGFloat(stack.arrangedSubviews.count)
    return count == 0 ? 0 : count * SwipeRowView.buttonWidth + (count + 1) * SwipeRowView.spacing
  }

  private var rtl: Bool { effectiveUserInterfaceLayoutDirection == .rightToLeft }
  /// The stack shown on the left of the row, which is the leading one unless right to left.
  var leftStack: UIStackView { rtl ? trailingView : leadingView }
  var rightStack: UIStackView { rtl ? leadingView : trailingView }

  override func didAddSubview(_ subview: UIView) {
    super.didAddSubview(subview)
    if subview !== leadingView && subview !== trailingView {
      sendSubviewToBack(leadingView)
      sendSubviewToBack(trailingView)
    }
    slide()
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    slide()
    accessibility.apply()
  }

  private func slide() {
    let left = max(offset, 0)
    let right = max(-offset, 0)
    leftStack.frame = CGRect(x: 0, y: 0, width: left, height: bounds.height)
    rightStack.frame = CGRect(x: bounds.width - right, y: 0, width: right, height: bounds.height)
    // On a full swipe the first button stretches over the side, as Mail's does.
    for (stack, shown) in [(leftStack, left), (rightStack, right)] {
      stack.isHidden = shown == 0
      stack.distribution = armed && stack.frame.width > 0 ? .fill : .fillEqually
    }
    for child in subviews where child !== leadingView && child !== trailingView {
      child.transform = CGAffineTransform(translationX: offset, y: 0)
    }
  }
}

/// Reveals a row's leading and trailing actions on a horizontal swipe; a full swipe runs the first.
final class HybridControlSwipeActions: HybridControlSwipeActionsSpec {
  typealias AllowedChildrenType = any NitroUIRenderer.View

  let view = SwipeRowView()
  let layoutNode = LayoutNode()
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []
  private let pan = SwipeGestureDelegate()
  private var start: CGFloat = 0
  private let haptics = UIImpactFeedbackGenerator(style: .medium)

  override init() throws {
    try super.init()
    pan.owner = self
    let recognizer = UIPanGestureRecognizer(target: pan, action: #selector(SwipeGestureDelegate.panned(_:)))
    recognizer.delegate = pan
    view.addGestureRecognizer(recognizer)
    let tap = UITapGestureRecognizer(target: pan, action: #selector(SwipeGestureDelegate.tapped(_:)))
    tap.delegate = pan
    view.addGestureRecognizer(tap)
  }

  // Rows re-render with new arrays of the same actions; only a real change rebuilds the buttons.
  private var needsUpdate = true
  var leading: [ControlSwipeAction] = [] { didSet { if !same(oldValue, leading) { needsUpdate = true } } }
  var trailing: [ControlSwipeAction] = [] { didSet { if !same(oldValue, trailing) { needsUpdate = true } } }
  var fullSwipe = true
  var tintColor = -1.0 { didSet { if oldValue != tintColor { needsUpdate = true } } }

  private func same(_ a: [ControlSwipeAction], _ b: [ControlSwipeAction]) -> Bool {
    a.count == b.count && zip(a, b).allSatisfy { x, y in
      x.title == y.title && x.icon == y.icon && x.destructive == y.destructive && x.color == y.color
    }
  }

  /// The one row open now, as a table view allows one; another row opening or a scroll closes it.
  private static weak var openRow: HybridControlSwipeActions?
  private var scrollObservation: NSKeyValueObservation?
  /// Set while the finger drags the row.
  private var panning = false
  var onAction: (any Callback<(String, Double), Void>)?

  var isOpen: Bool { view.offset != 0 }

  func afterUpdate() throws {
    guard needsUpdate else { return }
    needsUpdate = false
    fill(view.leadingView, leading, edge: "leading")
    fill(view.trailingView, trailing, edge: "trailing")
    view.accessibility.actions =
      leading.enumerated().map { index, action in (action.title, { [weak self] in self?.run("leading", index) }) }
      + trailing.enumerated().map { index, action in (action.title, { [weak self] in self?.run("trailing", index) }) }
    view.setNeedsLayout()
  }

  /// iOS 26's swipe buttons: a capsule per action with its symbol, in the action's colour.
  private func fill(_ stack: UIStackView, _ actions: [ControlSwipeAction], edge: String) {
    stack.arrangedSubviews.forEach { $0.removeFromSuperview() }
    // The first action sits nearest the edge the row was swiped from.
    let ordered = edge == "trailing" ? Array(actions.enumerated()).reversed() : Array(actions.enumerated())
    for (index, action) in ordered {
      var configuration = UIButton.Configuration.filled()
      configuration.image = action.icon.flatMap { UIImage(systemName: $0) }
      configuration.preferredSymbolConfigurationForImage = UIImage.SymbolConfiguration(textStyle: .body, scale: .large)
      if configuration.image == nil { configuration.title = action.title }
      configuration.cornerStyle = .capsule
      let background = themeTint(action.color)
        ?? (action.destructive == true ? .systemRed : themeTint(tintColor) ?? .systemBlue)
      configuration.baseBackgroundColor = background
      // White or black over the action's colour, whichever reads better, so a yellow flag stays legible.
      var white: CGFloat = 0
      background.resolvedColor(with: view.traitCollection).getWhite(&white, alpha: nil)
      configuration.baseForegroundColor = white > 0.7 ? .black : .white
      let button = UIButton(configuration: configuration, primaryAction: UIAction { [weak self] _ in
        self?.run(edge, index)
      })
      button.accessibilityLabel = action.title
      stack.addArrangedSubview(button)
    }
  }

  private func run(_ edge: String, _ index: Int) {
    settle(to: 0)
    report { try onAction?.callSync(edge, Double(index)) }
  }

  /// The side the offset reveals, and whether it has actions.
  private func side(for offset: CGFloat) -> (edge: String, stack: UIStackView)? {
    if offset == 0 { return nil }
    let stack = offset > 0 ? view.leftStack : view.rightStack
    let edge = stack === view.leadingView ? "leading" : "trailing"
    return stack.arrangedSubviews.isEmpty ? nil : (edge, stack)
  }

  fileprivate func panned(_ recognizer: UIPanGestureRecognizer) {
    switch recognizer.state {
    case .began:
      panning = true
      if let other = Self.openRow, other !== self { other.settle(to: 0) }
      start = view.offset
      haptics.prepare()
      watchScrolling()
    case .changed:
      let next = start + recognizer.translation(in: view).x
      guard let (_, stack) = side(for: next) else {
        view.offset = 0
        return
      }
      let reveal = view.revealWidth(stack)
      let magnitude = abs(next)
      // Past the buttons the row follows the finger for a full swipe, and resists without one.
      let shown = fullSwipe || magnitude <= reveal ? magnitude : reveal + (magnitude - reveal) / 3
      let arm = fullSwipe && magnitude > view.bounds.width * 0.6
      // The row tracks the finger; only the first button stretching on arming animates.
      view.offset = next > 0 ? shown : -shown
      if arm != view.armed {
        haptics.impactOccurred(intensity: arm ? 1 : 0.5)
        UIView.animate(withDuration: 0.2) { [view] in
          view.armed = arm
          view.offset = next > 0 ? shown : -shown
          view.layoutIfNeeded()
        }
      }
    default:
      panning = false
      let velocity = recognizer.velocity(in: view).x
      guard let (edge, stack) = side(for: view.offset) else { return settle(to: 0) }
      let actions = edge == "leading" ? leading : trailing
      if view.armed && actions.first?.destructive != true {
        // An action that keeps the row runs at release and the row springs closed, as Mail's do.
        commit(edge)
        settle(to: 0, velocity: velocity)
        return
      }
      if view.armed {
        let target = view.offset > 0 ? view.bounds.width : -view.bounds.width
        UIView.animate(withDuration: 0.2, animations: { [view] in view.offset = target }) { [weak self] _ in
          guard let self else { return }
          self.view.armed = false
          self.commit(edge)
          // A row the app keeps, because its action did not remove it, slides back.
          DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { [weak self] in self?.settle(to: 0) }
        }
        return
      }
      let reveal = view.revealWidth(stack)
      let open = abs(velocity) > 300 ? (velocity > 0) == (view.offset > 0) : abs(view.offset) > reveal / 2
      let target = open ? (view.offset > 0 ? reveal : -reveal) : 0
      settle(to: target, velocity: velocity)
      if open {
        Self.openRow = self
        closeOnOutsideTouch()
      }
    }
  }

  private func commit(_ edge: String) {
    report { try onAction?.callSync(edge, 0) }
  }

  private var outsideTap: UITapGestureRecognizer?

  /// While the row is open, a touch anywhere else in its list closes it and goes no further, as in
  /// a table view.
  private func closeOnOutsideTouch() {
    guard outsideTap == nil else { return }
    var ancestor = view.superview
    while let next = ancestor, !(next is UIScrollView) { ancestor = next.superview }
    guard let scroll = ancestor as? UIScrollView else { return }
    let tap = UITapGestureRecognizer(target: pan, action: #selector(SwipeGestureDelegate.tappedOutside(_:)))
    tap.cancelsTouchesInView = true
    // The other row gets no touch-down, so it does not flash its highlight before the tap closes this one.
    tap.delaysTouchesBegan = true
    tap.delegate = pan
    scroll.addGestureRecognizer(tap)
    outsideTap = tap
  }

  fileprivate func removeOutsideTap() {
    if let tap = outsideTap { tap.view?.removeGestureRecognizer(tap) }
    outsideTap = nil
  }

  /// Closes the row when the list it is in starts scrolling.
  private func watchScrolling() {
    guard scrollObservation == nil else { return }
    var ancestor = view.superview
    while let next = ancestor, !(next is UIScrollView) { ancestor = next.superview }
    guard let scroll = ancestor as? UIScrollView else { return }
    scrollObservation = scroll.observe(\.contentOffset) { [weak self] scroll, _ in
      // Only a scroll of the list closes the row, not the bounce of the row's own horizontal drag.
      guard scroll.isDragging, let self, !self.panning else { return }
      DispatchQueue.main.async { if self.isOpen { self.settle(to: 0) } }
    }
  }

  fileprivate func settle(to target: CGFloat, velocity: CGFloat = 0) {
    view.armed = false
    if target == 0 {
      if Self.openRow === self { Self.openRow = nil }
      removeOutsideTap()
    }
    let distance = target - view.offset
    let springVelocity = distance == 0 ? 0 : velocity / distance
    UIView.animate(
      withDuration: 0.35, delay: 0, usingSpringWithDamping: 0.85, initialSpringVelocity: springVelocity,
      options: [.allowUserInteraction]
    ) { [view] in
      view.offset = target
      view.layoutIfNeeded()
    }
  }
}

/// The row's gesture target; UIKit needs an NSObject, which a hybrid object cannot be.
private final class SwipeGestureDelegate: NSObject, UIGestureRecognizerDelegate {
  weak var owner: HybridControlSwipeActions?

  @objc func panned(_ recognizer: UIPanGestureRecognizer) { owner?.panned(recognizer) }

  /// A tap on the slid row closes it instead of reaching the row's content.
  @objc func tapped(_ recognizer: UITapGestureRecognizer) { owner?.settle(to: 0) }

  @objc func tappedOutside(_ recognizer: UITapGestureRecognizer) { owner?.settle(to: 0) }

  /// The navigation controller's back gestures win over the row's.
  func gestureRecognizer(
    _ recognizer: UIGestureRecognizer, shouldBeRequiredToFailBy other: UIGestureRecognizer
  ) -> Bool { false }

  func gestureRecognizer(
    _ recognizer: UIGestureRecognizer, shouldRequireFailureOf other: UIGestureRecognizer
  ) -> Bool {
    if other is UIScreenEdgePanGestureRecognizer { return true }
    // iOS 26's full-width back swipe goes first only for a drag toward the side with no actions,
    // which this row's pan never begins for, so it needs no failure requirement.
    return false
  }


  func gestureRecognizerShouldBegin(_ recognizer: UIGestureRecognizer) -> Bool {
    guard let owner else { return false }
    // The list-wide tap only takes touches outside the open row's buttons.
    if let tap = recognizer as? UITapGestureRecognizer, tap.view !== owner.view {
      let point = tap.location(in: owner.view)
      return !(owner.view.bounds.contains(point) && (owner.view.leadingView.frame.contains(point) || owner.view.trailingView.frame.contains(point)))
    }
    if let pan = recognizer as? UIPanGestureRecognizer {
      // Only horizontal drags; vertical ones keep scrolling the list.
      let velocity = pan.velocity(in: pan.view)
      guard abs(velocity.x) > abs(velocity.y) else { return false }
      // An open row closes either way; a closed one only moves toward a side with actions, so a
      // drag the other way still reaches the back gesture.
      if owner.isOpen { return true }
      guard let view = pan.view as? SwipeRowView else { return false }
      let revealed = velocity.x > 0 ? view.leftStack : view.rightStack
      return !revealed.arrangedSubviews.isEmpty
    }
    guard owner.isOpen, let view = recognizer.view as? SwipeRowView else { return false }
    let point = recognizer.location(in: view)
    return !view.leadingView.frame.contains(point) && !view.trailingView.frame.contains(point)
  }
}

/// Gives the scroll view inside it a UIRefreshControl, which shows under a large title as Mail's does.
final class HybridControlRefresh: HybridControlRefreshSpec {
  typealias AllowedChildrenType = any NitroUIRenderer.View

  let view = RefreshHostView()
  let layoutNode = LayoutNode()
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []
  private let control = UIRefreshControl()

  override init() throws {
    try super.init()
    control.addAction(UIAction { [weak self] _ in
      report { try self?.onRefresh?.callSync(()) }
    }, for: .valueChanged)
    view.onLayout = { [weak self] in self?.attach() }
  }

  var refreshing = false { didSet { apply() } }
  var tintColor = -1.0 { didSet { control.tintColor = themeTint(tintColor) } }
  var onRefresh: (any Callback<(), Void>)?

  private func attach() {
    guard let scroll = view.scrollView, scroll.refreshControl !== control else { return }
    scroll.refreshControl = control
    scroll.alwaysBounceVertical = true
    apply()
  }

  private func apply() {
    if refreshing && !control.isRefreshing {
      control.beginRefreshing()
      // A refresh the app started shows the control by scrolling to it, as a pull would.
      if let scroll = view.scrollView, !scroll.isDragging {
        let top = -scroll.adjustedContentInset.top
        if scroll.contentOffset.y <= top + 1 {
          scroll.setContentOffset(CGPoint(x: scroll.contentOffset.x, y: top - control.frame.height), animated: true)
        }
      }
    } else if !refreshing && control.isRefreshing {
      // Ending while the finger is still down makes the content jump, so it waits for the release.
      if let scroll = view.scrollView, scroll.isTracking {
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) { [weak self] in self?.apply() }
        return
      }
      control.endRefreshing()
    }
  }
}

/// Finds the first scroll view among its descendants once they are laid out.
final class RefreshHostView: UIView {
  var onLayout: (() -> Void)?

  var scrollView: UIScrollView? {
    var queue = subviews
    while !queue.isEmpty {
      let next = queue.removeFirst()
      if let scroll = next as? UIScrollView { return scroll }
      queue.append(contentsOf: next.subviews)
    }
    return nil
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    onLayout?()
  }
}

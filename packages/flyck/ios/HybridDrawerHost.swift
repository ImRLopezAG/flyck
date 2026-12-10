internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

// A drawer for a flyck `navigator: "drawer"` layout.
//
// Regular width: a UISplitViewController whose primary column is a `.sidebar` list, docked
// beside the routed content. Compact width: the same list in a panel that UIKit presents over
// the screen from the leading edge, with a dimming view, and that follows the finger through an
// interactive transition from a screen-edge pan. The routed content stays a Yoga child of the
// host view in both, and React moves it aside by the drawer's width while the list is docked.

/// The section titles, read by the list's layout as it lays each section out.
private final class SectionTitles {
  var values: [String] = []
}

/// The drawer's list: `UICollectionLayoutListConfiguration` with the sidebar appearance.
final class DrawerListController: UICollectionViewController {
  var onSelect: ((String) -> Void)?
  private let titles: SectionTitles
  private var items: [DrawerHostItem] = []
  private var selectedId = ""
  private var tint: UIColor?
  private var dataSource: UICollectionViewDiffableDataSource<Int, String>?

  init() {
    let titles = SectionTitles()
    let layout = UICollectionViewCompositionalLayout { index, environment in
      var config = UICollectionLayoutListConfiguration(appearance: .sidebar)
      let title = index < titles.values.count ? titles.values[index] : ""
      config.headerMode = title.isEmpty ? .none : .supplementary
      return NSCollectionLayoutSection.list(using: config, layoutEnvironment: environment)
    }
    self.titles = titles
    super.init(collectionViewLayout: layout)
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) { fatalError("init(coder:) is not supported") }

  override func viewDidLoad() {
    super.viewDidLoad()
    let cell = UICollectionView.CellRegistration<UICollectionViewListCell, String> { [weak self] cell, _, id in
      guard let self, let item = items.first(where: { $0.id == id }) else { return }
      var content = UIListContentConfiguration.sidebarCell()
      content.text = item.title
      if let icon = item.iosIcon, !icon.isEmpty {
        content.image = UIImage(systemName: icon)
      }
      cell.contentConfiguration = content
      cell.accessories = item.badge.isEmpty ? [] : [.label(text: item.badge)]
      cell.tintColor = tint
      cell.accessibilityIdentifier = "drawer-item-\(item.id)"
      cell.accessibilityLabel = item.accessibilityLabel.isEmpty ? nil : item.accessibilityLabel
      cell.accessibilityValue = item.badge.isEmpty ? nil : item.badge
    }
    let header = UICollectionView.SupplementaryRegistration<UICollectionViewListCell>(
      elementKind: UICollectionView.elementKindSectionHeader
    ) { [weak self] header, _, indexPath in
      var content = UIListContentConfiguration.sidebarHeader()
      content.text = self?.titles.values[safe: indexPath.section] ?? ""
      header.contentConfiguration = content
      header.accessibilityTraits.insert(.header)
    }
    let dataSource = UICollectionViewDiffableDataSource<Int, String>(collectionView: collectionView) {
      collectionView, indexPath, id in
      collectionView.dequeueConfiguredReusableCell(using: cell, for: indexPath, item: id)
    }
    dataSource.supplementaryViewProvider = { collectionView, _, indexPath in
      collectionView.dequeueConfiguredReusableSupplementary(using: header, for: indexPath)
    }
    self.dataSource = dataSource
    collectionView.accessibilityIdentifier = "drawer-list"
    apply()
  }

  func update(sections: [String], items: [DrawerHostItem], selectedId: String, tint: UIColor?) {
    titles.values = sections
    self.items = items
    self.selectedId = selectedId
    self.tint = tint
    if isViewLoaded { apply() }
  }

  private func apply() {
    guard let dataSource else { return }
    var snapshot = NSDiffableDataSourceSnapshot<Int, String>()
    let sectionCount = max(titles.values.count, (items.map { Int($0.section) }.max() ?? -1) + 1)
    snapshot.appendSections(Array(0..<sectionCount))
    for item in items {
      snapshot.appendItems([item.id], toSection: Int(item.section))
    }
    snapshot.reconfigureItems(snapshot.itemIdentifiers)
    collectionView.collectionViewLayout.invalidateLayout()
    dataSource.apply(snapshot, animatingDifferences: false) { [weak self] in self?.showSelection() }
  }

  private func showSelection() {
    guard let dataSource else { return }
    for path in collectionView.indexPathsForSelectedItems ?? [] where dataSource.itemIdentifier(for: path) != selectedId {
      collectionView.deselectItem(at: path, animated: false)
    }
    if let path = dataSource.indexPath(for: selectedId) {
      collectionView.selectItem(at: path, animated: false, scrollPosition: [])
    }
  }

  override func collectionView(_ collectionView: UICollectionView, didSelectItemAt indexPath: IndexPath) {
    guard let id = dataSource?.itemIdentifier(for: indexPath) else { return }
    selectedId = id
    onSelect?(id)
  }
}

private extension Array {
  subscript(safe index: Int) -> Element? { indices.contains(index) ? self[index] : nil }
}

/// The compact panel's navigation controller: the escape gesture closes it.
private final class DrawerPanelNavigationController: UINavigationController {
  override func accessibilityPerformEscape() -> Bool {
    dismiss(animated: true)
    return true
  }
}

/// Slides the panel in from, and out to, the leading edge.
private final class DrawerAnimator: NSObject, UIViewControllerAnimatedTransitioning {
  let presenting: Bool
  init(presenting: Bool) { self.presenting = presenting }

  func transitionDuration(using context: (any UIViewControllerContextTransitioning)?) -> TimeInterval { 0.3 }

  func animateTransition(using context: any UIViewControllerContextTransitioning) {
    guard let controller = context.viewController(forKey: presenting ? .to : .from) else {
      context.completeTransition(false)
      return
    }
    let container = context.containerView
    let shown = presenting ? context.finalFrame(for: controller) : controller.view.frame
    var hidden = shown
    let rtl = container.effectiveUserInterfaceLayoutDirection == .rightToLeft
    hidden.origin.x = rtl ? container.bounds.width : -shown.width
    if presenting {
      container.addSubview(controller.view)
      controller.view.frame = hidden
    }
    let options: UIView.AnimationOptions = context.isInteractive ? [.curveLinear] : [.curveEaseOut]
    UIView.animate(withDuration: transitionDuration(using: context), delay: 0, options: options) {
      controller.view.frame = self.presenting ? shown : hidden
    } completion: { _ in
      context.completeTransition(!context.transitionWasCancelled)
    }
  }
}

/// Dims the screen beside the panel. Tapping it, or activating it with VoiceOver, closes the panel.
private final class DrawerDimmingView: UIView {
  var onClose: (() -> Void)?

  override init(frame: CGRect) {
    super.init(frame: frame)
    backgroundColor = UIColor.black.withAlphaComponent(0.32)
    isAccessibilityElement = true
    accessibilityTraits = .button
    accessibilityLabel = NSLocalizedString("Close menu", comment: "Closes the drawer")
    addGestureRecognizer(UITapGestureRecognizer(target: self, action: #selector(tapped)))
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) { fatalError("init(coder:) is not supported") }

  @objc private func tapped() { onClose?() }

  override func accessibilityActivate() -> Bool {
    onClose?()
    return true
  }
}

private final class DrawerPresentationController: UIPresentationController {
  let dimming = DrawerDimmingView()
  var width: CGFloat = 300
  var onPresented: ((Bool) -> Void)?
  var onDismissed: ((Bool) -> Void)?
  var onPan: ((UIPanGestureRecognizer) -> Void)?

  override var frameOfPresentedViewInContainerView: CGRect {
    guard let container = containerView else { return .zero }
    let shown = min(width, container.bounds.width - 56)
    let rtl = container.effectiveUserInterfaceLayoutDirection == .rightToLeft
    return CGRect(x: rtl ? container.bounds.width - shown : 0, y: 0, width: shown, height: container.bounds.height)
  }

  override func presentationTransitionWillBegin() {
    guard let container = containerView else { return }
    dimming.frame = container.bounds
    dimming.alpha = 0
    dimming.onClose = { [weak self] in self?.presentedViewController.dismiss(animated: true) }
    container.insertSubview(dimming, at: 0)
    presentedViewController.view.accessibilityViewIsModal = true
    animateAlongside { self.dimming.alpha = 1 }
  }

  override func presentationTransitionDidEnd(_ completed: Bool) {
    if completed {
      let pan = UIPanGestureRecognizer(target: self, action: #selector(panned(_:)))
      containerView?.addGestureRecognizer(pan)
    } else {
      dimming.removeFromSuperview()
    }
    onPresented?(completed)
  }

  override func dismissalTransitionWillBegin() {
    animateAlongside { self.dimming.alpha = 0 }
  }

  override func dismissalTransitionDidEnd(_ completed: Bool) {
    if completed { dimming.removeFromSuperview() }
    onDismissed?(completed)
  }

  override func containerViewWillLayoutSubviews() {
    super.containerViewWillLayoutSubviews()
    dimming.frame = containerView?.bounds ?? .zero
    presentedView?.frame = frameOfPresentedViewInContainerView
  }

  @objc private func panned(_ pan: UIPanGestureRecognizer) { onPan?(pan) }

  private func animateAlongside(_ animations: @escaping () -> Void) {
    guard let coordinator = presentedViewController.transitionCoordinator else {
      animations()
      return
    }
    coordinator.animate(alongsideTransition: { _ in animations() })
  }
}

/// The compact panel's custom presentation, interactive while a pan drives it.
private final class DrawerTransition: NSObject, UIViewControllerTransitioningDelegate {
  var width: CGFloat = 300
  var interaction: UIPercentDrivenInteractiveTransition?
  var onPresented: ((Bool) -> Void)?
  var onDismissed: ((Bool) -> Void)?
  var onPan: ((UIPanGestureRecognizer) -> Void)?

  func presentationController(
    forPresented presented: UIViewController, presenting: UIViewController?, source: UIViewController
  ) -> UIPresentationController? {
    let controller = DrawerPresentationController(presentedViewController: presented, presenting: presenting)
    controller.width = width
    controller.onPresented = { [weak self] in self?.onPresented?($0) }
    controller.onDismissed = { [weak self] in self?.onDismissed?($0) }
    controller.onPan = { [weak self] in self?.onPan?($0) }
    return controller
  }

  func animationController(
    forPresented presented: UIViewController, presenting: UIViewController, source: UIViewController
  ) -> (any UIViewControllerAnimatedTransitioning)? {
    DrawerAnimator(presenting: true)
  }

  func animationController(forDismissed dismissed: UIViewController) -> (any UIViewControllerAnimatedTransitioning)? {
    DrawerAnimator(presenting: false)
  }

  func interactionControllerForPresentation(
    using animator: any UIViewControllerAnimatedTransitioning
  ) -> (any UIViewControllerInteractiveTransitioning)? {
    interaction
  }

  func interactionControllerForDismissal(
    using animator: any UIViewControllerAnimatedTransitioning
  ) -> (any UIViewControllerInteractiveTransitioning)? {
    interaction
  }
}

/// Lays its subviews out with Yoga, and tells the drawer when its size or size class changes.
final class DrawerHostView: UIView {
  var onLayout: (() -> Void)?

  override func layoutSubviews() {
    super.layoutSubviews()
    onLayout?()
  }

  override func traitCollectionDidChange(_ previousTraitCollection: UITraitCollection?) {
    super.traitCollectionDidChange(previousTraitCollection)
    onLayout?()
  }
}

final class HybridDrawerHost: HybridDrawerHostSpec {
  typealias AllowedChildrenType = any View

  let view = DrawerHostView()
  let layoutNode = LayoutNode()
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  private let split = UISplitViewController(style: .doubleColumn)
  private let sidebar = DrawerListController()
  private let standIn = UIViewController()
  private let panel = DrawerListController()
  private lazy var panelNavigation: UINavigationController = DrawerPanelNavigationController(rootViewController: panel)
  private let transition = DrawerTransition()
  private let edgePan = UIScreenEdgePanGestureRecognizer()
  private weak var parentController: UIViewController?
  /// Whether the list is beside the content now: the split is shown with its sidebar.
  private var permanent = false
  /// Set by `close()` while permanent: the sidebar column is hidden until `open()`.
  private var sidebarHidden = false
  private var docked = false
  private var dockedRightToLeft = false
  private var panelShown = false
  private var needsUpdate = true

  var sections: [String] = [] { didSet { needsUpdate = true } }
  var items: [DrawerHostItem] = [] { didSet { needsUpdate = true } }
  var selectedId = "" { didSet { needsUpdate = true } }
  var title = "" { didSet { needsUpdate = true } }
  var drawerType: DrawerHostType = .automatic { didSet { needsUpdate = true } }
  var drawerWidth = 300.0 { didSet { needsUpdate = true } }
  var swipeEnabled = true { didSet { needsUpdate = true } }
  /// Android only: iOS shows the drawer from the sidebar button its screen adds itself.
  var navigationIcon = false
  var navigationIconShown: Bool { false }
  var tintColor = -1.0 { didSet { needsUpdate = true } }
  var onSelect: (any Callback<String, Void>)?
  var onOpenChange: (any Callback<Bool, Void>)?
  var onContentInsetChange: (any Callback<(Double, Double), Void>)?

  var isOpen: Bool { permanent ? !sidebarHidden : panelShown }

  var panelFrame: [Double] {
    guard panelShown, let panelView = panelNavigation.view, let window = panelView.window else {
      return [0, 0, 0, 0, 0, 0]
    }
    let frame = panelView.convert(panelView.bounds, to: window)
    return [frame.minX, frame.minY, frame.width, frame.height, window.bounds.width, window.bounds.height]
      .map { Double($0) }
  }

  override init() throws {
    try super.init()
    split.setViewController(sidebar, for: .primary)
    split.setViewController(standIn, for: .secondary)
    split.preferredSplitBehavior = .tile
    split.presentsWithGesture = false
    split.displayModeButtonVisibility = .never
    split.view.backgroundColor = .clear
    standIn.view.backgroundColor = .clear
    sidebar.navigationController?.setNavigationBarHidden(true, animated: false)
    standIn.navigationController?.setNavigationBarHidden(true, animated: false)
    split.view.isHidden = true
    view.insertSubview(split.view, at: 0)
    split.view.frame = view.bounds
    split.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    if #available(iOS 17.0, *) {
      // The split shows only where there is room for both columns, so it never collapses.
      split.traitOverrides.horizontalSizeClass = .regular
    }

    panelNavigation.modalPresentationStyle = .custom
    panelNavigation.transitioningDelegate = transition
    panelNavigation.navigationBar.prefersLargeTitles = true
    panel.navigationItem.largeTitleDisplayMode = .always

    let select: (String) -> Void = { [weak self] id in self?.select(id) }
    sidebar.onSelect = select
    panel.onSelect = select
    transition.onPresented = { [weak self] completed in self?.setPanelShown(completed) }
    transition.onDismissed = { [weak self] completed in self?.setPanelShown(!completed) }
    transition.onPan = { [weak self] pan in self?.panToClose(pan) }

    edgePan.addTarget(self, action: #selector(edgePanned(_:)))
    view.addGestureRecognizer(edgePan)
    view.onLayout = { [weak self] in self?.updateMode() }
  }

  func attachTo(parent: any HybridViewControllerSpec) throws {
    let controller = parent.viewController
    parentController = controller
    controller.addChild(split)
    split.didMove(toParent: controller)
    if #unavailable(iOS 17.0) {
      controller.setOverrideTraitCollection(UITraitCollection(horizontalSizeClass: .regular), forChild: split)
    }
    updateMode()
  }

  func removeFromParent() throws {
    if panelNavigation.presentingViewController != nil {
      panelNavigation.dismiss(animated: false)
    }
    split.willMove(toParent: nil)
    split.removeFromParent()
    parentController = nil
  }

  func afterUpdate() throws {
    guard needsUpdate else { return }
    needsUpdate = false
    let tint = tintColor < 0 ? nil : UIColor(rgba: UInt32(tintColor))
    sidebar.update(sections: sections, items: items, selectedId: selectedId, tint: tint)
    panel.update(sections: sections, items: items, selectedId: selectedId, tint: tint)
    panel.navigationItem.title = title.isEmpty ? nil : title
    panelNavigation.navigationBar.tintColor = tint
    let width = CGFloat(drawerWidth)
    split.minimumPrimaryColumnWidth = width
    split.maximumPrimaryColumnWidth = width
    split.preferredPrimaryColumnWidth = width
    transition.width = width
    updateMode()
  }

  func open(animated: Bool) throws {
    if permanent {
      sidebarHidden = false
      updateMode()
      try? onOpenChange?.callSync(true)
    } else {
      presentPanel(animated: animated)
    }
  }

  func close(animated: Bool) throws {
    if permanent {
      sidebarHidden = true
      updateMode()
      try? onOpenChange?.callSync(false)
    } else if panelNavigation.presentingViewController != nil {
      panelNavigation.dismiss(animated: animated)
    }
  }

  // MARK: - Mode

  private func updateMode() {
    let width = view.bounds.width
    guard width > 0 else { return }
    let next: Bool
    switch drawerType {
    case .permanent: next = true
    case .modal: next = false
    case .automatic:
      // Room for the list and a readable column of content beside it.
      next = view.traitCollection.horizontalSizeClass == .regular && width >= CGFloat(drawerWidth) + 480
    }
    if next != permanent {
      permanent = next
      if permanent, panelNavigation.presentingViewController != nil {
        panelNavigation.dismiss(animated: false)
      }
    }
    split.view.isHidden = !permanent
    if permanent {
      split.preferredDisplayMode = sidebarHidden ? .secondaryOnly : .oneBesideSecondary
    }
    let rtl = view.effectiveUserInterfaceLayoutDirection == .rightToLeft
    edgePan.edges = rtl ? .right : .left
    edgePan.isEnabled = !permanent && swipeEnabled
    let nextDocked = permanent && !sidebarHidden
    if nextDocked != docked || rtl != dockedRightToLeft {
      docked = nextDocked
      dockedRightToLeft = rtl
      let inset = nextDocked ? drawerWidth : 0
      try? onContentInsetChange?.callSync((rtl ? 0 : inset, rtl ? inset : 0))
    }
  }

  // MARK: - Compact panel

  private func presentPanel(animated: Bool) {
    guard let presenter = parentController, panelNavigation.presentingViewController == nil else { return }
    // Present from the controller that presents over everything around this screen.
    var top = presenter
    while let presented = top.presentedViewController, !presented.isBeingDismissed { top = presented }
    top.present(panelNavigation, animated: animated)
  }

  private func setPanelShown(_ shown: Bool) {
    guard shown != panelShown else { return }
    panelShown = shown
    try? onOpenChange?.callSync(shown)
    if shown {
      UIAccessibility.post(notification: .screenChanged, argument: panelNavigation.view)
    }
  }

  private func select(_ id: String) {
    selectedId = id
    try? onSelect?.callSync(id)
    if !permanent, panelNavigation.presentingViewController != nil {
      panelNavigation.dismiss(animated: true)
    }
  }

  /// Progress of a horizontal drag toward the open position, from 0 to 1.
  private func progress(_ pan: UIPanGestureRecognizer, opening: Bool) -> (CGFloat, CGFloat) {
    let rtl = view.effectiveUserInterfaceLayoutDirection == .rightToLeft
    let direction: CGFloat = (rtl ? -1 : 1) * (opening ? 1 : -1)
    let reference = pan.view ?? view
    let distance = pan.translation(in: reference).x * direction
    let velocity = pan.velocity(in: reference).x * direction
    let width = max(1, min(CGFloat(drawerWidth), reference.bounds.width - 56))
    return (max(0, min(1, distance / width)), velocity)
  }

  @objc private func edgePanned(_ pan: UIScreenEdgePanGestureRecognizer) {
    drive(pan, opening: true)
  }

  private func panToClose(_ pan: UIPanGestureRecognizer) {
    drive(pan, opening: false)
  }

  private func drive(_ pan: UIPanGestureRecognizer, opening: Bool) {
    let (value, velocity) = progress(pan, opening: opening)
    switch pan.state {
    case .began:
      let interaction = UIPercentDrivenInteractiveTransition()
      transition.interaction = interaction
      if opening { presentPanel(animated: true) } else { panelNavigation.dismiss(animated: true) }
    case .changed:
      transition.interaction?.update(value)
    case .ended:
      if value > 0.4 || velocity > 600 { transition.interaction?.finish() } else { transition.interaction?.cancel() }
      transition.interaction = nil
    default:
      transition.interaction?.cancel()
      transition.interaction = nil
    }
  }
}

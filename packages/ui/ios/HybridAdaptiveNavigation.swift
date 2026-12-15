internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

/// The navigation chrome of an adaptive layout: an iPad sidebar list, or a tab bar in compact
/// windows. iOS has no rail, so `rail` draws the sidebar. The selection is controlled: a tap
/// reports the destination's key and the view keeps showing `selectedKey` until JavaScript moves it.
final class HybridAdaptiveNavigation: HybridAdaptiveNavigationSpec {
  // UIKit delegates require NSObject. Nitro supplies a different superclass for hybrids.
  private final class Delegate: NSObject, UICollectionViewDelegate, UITabBarDelegate {
    weak var owner: HybridAdaptiveNavigation?

    func collectionView(_ view: UICollectionView, shouldSelectItemAt path: IndexPath) -> Bool {
      owner?.canSelect(path) ?? false
    }

    func collectionView(_ view: UICollectionView, didSelectItemAt path: IndexPath) {
      owner?.selectedRow(path)
    }

    func tabBar(_ tabBar: UITabBar, didSelect item: UITabBarItem) {
      owner?.selectedTab(item)
    }
  }

  private let delegate = Delegate()
  typealias AllowedChildrenType = Never

  let layoutNode = LayoutNode()
  private let hosted: HostedContent
  var view: HostedContainerView { hosted.container }
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  private lazy var sidebar: UICollectionView = {
    var configuration = UICollectionLayoutListConfiguration(appearance: .sidebar)
    configuration.headerMode = .supplementary
    let list = UICollectionView(frame: .zero, collectionViewLayout: UICollectionViewCompositionalLayout.list(using: configuration))
    list.delegate = delegate
    list.selectionFollowsFocus = true
    return list
  }()
  private lazy var source = makeSource()
  private let tabBar = UITabBar()
  private var shown: NavigationPresentation?

  override init() throws {
    hosted = HostedContent(layoutNode: layoutNode)
    try super.init()
    delegate.owner = self
    tabBar.delegate = delegate
  }

  private var needsUpdate = true
  private var itemsChanged = true
  var presentation: NavigationPresentation = .sidebar { didSet { needsUpdate = true } }
  var destinations: [NavigationDestination] = [] { didSet { needsUpdate = true; itemsChanged = true } }
  var selectedKey = "" { didSet { needsUpdate = true } }
  var title = "" { didSet { needsUpdate = true; itemsChanged = true } }
  var tintColor = -1.0 { didSet { needsUpdate = true } }
  var onSelect: (any Callback<(String), Void>)?

  func afterUpdate() throws {
    guard needsUpdate else { return }
    needsUpdate = false
    let tint = themeTint(tintColor)
    if presentation == .bar {
      if shown != .bar { hosted.host(tabBar) }
      tabBar.tintColor = tint
      applyTabs()
    } else {
      if shown == nil || shown == .bar { hosted.host(sidebar) }
      sidebar.tintColor = tint
      applySidebar()
    }
    itemsChanged = false
    shown = presentation
  }

  // MARK: Sidebar

  private func makeSource() -> UICollectionViewDiffableDataSource<Int, String> {
    let cell = UICollectionView.CellRegistration<UICollectionViewListCell, String> { [weak self] cell, _, key in
      guard let destination = self?.destinations.first(where: { $0.key == key }) else { return }
      var content = UIListContentConfiguration.sidebarCell()
      content.text = destination.title
      content.image = destination.icon.flatMap { UIImage(systemName: $0) }
      cell.contentConfiguration = content
      let badge = destination.badge ?? ""
      cell.accessories = badge.isEmpty ? [] : [.label(text: badge)]
      cell.accessibilityTraits = destination.disabled == true ? [.button, .notEnabled] : .button
      cell.contentView.alpha = destination.disabled == true ? 0.4 : 1
    }
    let header = UICollectionView.SupplementaryRegistration<UICollectionViewListCell>(
      elementKind: UICollectionView.elementKindSectionHeader
    ) { [weak self] header, _, _ in
      var content = UIListContentConfiguration.sidebarHeader()
      content.text = self?.title
      header.contentConfiguration = content
    }
    let source = UICollectionViewDiffableDataSource<Int, String>(collectionView: sidebar) { list, path, key in
      list.dequeueConfiguredReusableCell(using: cell, for: path, item: key)
    }
    source.supplementaryViewProvider = { list, _, path in
      list.dequeueConfiguredReusableSupplementary(using: header, for: path)
    }
    return source
  }

  private func applySidebar() {
    if itemsChanged || shown != presentation {
      var snapshot = NSDiffableDataSourceSnapshot<Int, String>()
      snapshot.appendSections([0])
      snapshot.appendItems(destinations.map(\.key))
      source.applySnapshotUsingReloadData(snapshot)
    }
    showSelection()
  }

  private func showSelection() {
    let selected = source.indexPath(for: selectedKey)
    for path in sidebar.indexPathsForSelectedItems ?? [] where path != selected {
      sidebar.deselectItem(at: path, animated: false)
    }
    if let selected { sidebar.selectItem(at: selected, animated: false, scrollPosition: []) }
  }

  private func canSelect(_ indexPath: IndexPath) -> Bool {
    guard let key = source.itemIdentifier(for: indexPath) else { return false }
    return destinations.first(where: { $0.key == key })?.disabled != true
  }

  private func selectedRow(_ indexPath: IndexPath) {
    guard let key = source.itemIdentifier(for: indexPath) else { return }
    // Controlled: the list shows `selectedKey` until JavaScript adopts the new key.
    showSelection()
    if key != selectedKey { report { try self.onSelect?.callSync(key) } }
  }

  // MARK: Tab bar

  private func applyTabs() {
    if itemsChanged || shown != presentation {
      let items = destinations.enumerated().map { index, destination in
        let item = UITabBarItem(title: destination.title, image: destination.icon.flatMap { UIImage(systemName: $0) }, tag: index)
        let badge = destination.badge ?? ""
        item.badgeValue = badge.isEmpty ? nil : badge
        item.isEnabled = destination.disabled != true
        return item
      }
      tabBar.setItems(items, animated: false)
      hosted.invalidate()
    }
    let index = destinations.firstIndex(where: { $0.key == selectedKey })
    tabBar.selectedItem = index.flatMap { tabBar.items?[$0] }
  }

  private func selectedTab(_ item: UITabBarItem) {
    guard destinations.indices.contains(item.tag) else { return }
    let key = destinations[item.tag].key
    let index = destinations.firstIndex(where: { $0.key == selectedKey })
    tabBar.selectedItem = index.flatMap { tabBar.items?[$0] }
    if key != selectedKey { report { try self.onSelect?.callSync(key) } }
  }
}

/// iOS reports no folds: no iPhone or iPad folds its window.
final class HybridWindowPosture: HybridWindowPostureSpec {
  var folds: [WindowFold] { [] }
  func observe(listener: any Callback<([WindowFold]), Void>) throws {}
  func stop() throws {}
}

internal import NitroModules
internal import NitroUIRenderer
internal import UIKit
internal import UniformTypeIdentifiers

final class HybridControlInputRegion: HybridControlInputRegionSpec {
  typealias AllowedChildrenType = any View
  let view = InputRegionView()
  let layoutNode = LayoutNode()
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  var dragText: String? {
    didSet { view.drag.isEnabled = dragText != nil }
  }
  var shortcuts: [ControlInputShortcut] = [] {
    didSet {
      view.focusTap.isEnabled = !shortcuts.isEmpty
      if shortcuts.isEmpty && view.isFirstResponder { view.resignFirstResponder() }
      if view.isFirstResponder { UIMenuSystem.main.setNeedsRebuild() }
    }
  }
  var onShortcut: (any Callback<(Double), Void>)?
  var onDropText: (any Callback<(String), Void>)? {
    didSet { view.updateDrop() }
  }
  var onHoverChange: (any Callback<(Bool), Void>)? {
    didSet { view.hover.isEnabled = onHoverChange != nil }
  }

  override init() throws {
    try super.init()
    view.owner = self
    view.drag.isEnabled = false
    view.addInteraction(view.drag)
    view.hover.isEnabled = false
    view.addGestureRecognizer(view.hover)
    view.focusTap.isEnabled = false
    view.focusTap.cancelsTouchesInView = false
    view.focusTap.delegate = view
    view.addGestureRecognizer(view.focusTap)
  }
}

final class InputRegionView: UIView, UIDragInteractionDelegate, UIDropInteractionDelegate, UIGestureRecognizerDelegate {
  weak var owner: HybridControlInputRegion?
  lazy var drag = UIDragInteraction(delegate: self)
  private lazy var drop = UIDropInteraction(delegate: self)
  lazy var focusTap = UITapGestureRecognizer(target: self, action: #selector(focusRegion))
  lazy var hover = UIHoverGestureRecognizer(target: self, action: #selector(hoverChanged))
  private var dropGeneration = 0

  override var canBecomeFirstResponder: Bool { owner?.shortcuts.isEmpty == false }

  func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer, shouldReceive touch: UITouch) -> Bool {
    var target = touch.view
    while let child = target, child !== self {
      if child is UIControl || child is UITextInput || child is InputRegionView { return false }
      target = child.superview
    }
    return true
  }

  func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer,
                         shouldRecognizeSimultaneouslyWith otherGestureRecognizer: UIGestureRecognizer) -> Bool {
    true
  }

  @objc private func focusRegion() { becomeFirstResponder() }

  override var keyCommands: [UIKeyCommand]? {
    guard isFirstResponder else { return nil }
    return owner?.shortcuts.map { shortcut in
      var flags: UIKeyModifierFlags = []
      if shortcut.primary { flags.insert(.command) }
      if shortcut.shift { flags.insert(.shift) }
      if shortcut.alt { flags.insert(.alternate) }
      return UIKeyCommand(input: shortcut.key, modifierFlags: flags, action: #selector(runShortcut(_:)))
    }
  }

  @objc private func runShortcut(_ command: UIKeyCommand) {
    guard let index = keyCommands?.firstIndex(where: {
      $0.input == command.input && $0.modifierFlags == command.modifierFlags
    }) else { return }
    report { try owner?.onShortcut?.callSync(Double(index)) }
  }

  @objc private func hoverChanged() {
    switch hover.state {
    case .began: report { try owner?.onHoverChange?.callSync(true) }
    case .ended, .cancelled: report { try owner?.onHoverChange?.callSync(false) }
    default: break
    }
  }

  func dragInteraction(_ interaction: UIDragInteraction, itemsForBeginning session: UIDragSession) -> [UIDragItem] {
    guard let text = owner?.dragText else { return [] }
    return [UIDragItem(itemProvider: NSItemProvider(object: text as NSString))]
  }

  func updateDrop() {
    dropGeneration &+= 1
    if owner?.onDropText == nil {
      removeInteraction(drop)
    } else if drop.view == nil {
      addInteraction(drop)
    }
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    if window == nil { dropGeneration &+= 1 }
  }

  private func textProvider(_ session: UIDropSession) -> NSItemProvider? {
    session.items.lazy.map(\.itemProvider).first {
      $0.hasItemConformingToTypeIdentifier(UTType.plainText.identifier) && $0.canLoadObject(ofClass: NSString.self)
    }
  }

  func dropInteraction(_ interaction: UIDropInteraction, canHandle session: UIDropSession) -> Bool {
    owner?.onDropText != nil && textProvider(session) != nil
  }

  func dropInteraction(_ interaction: UIDropInteraction, sessionDidUpdate session: UIDropSession) -> UIDropProposal {
    UIDropProposal(operation: .copy)
  }

  func dropInteraction(_ interaction: UIDropInteraction, performDrop session: UIDropSession) {
    let generation = dropGeneration
    textProvider(session)?.loadObject(ofClass: NSString.self) { [weak self] object, _ in
      guard let text = object as? String else { return }
      DispatchQueue.main.async { [weak self] in
        guard let self, self.window != nil, self.dropGeneration == generation else { return }
        report { try self.owner?.onDropText?.callSync(text) }
      }
    }
  }
}

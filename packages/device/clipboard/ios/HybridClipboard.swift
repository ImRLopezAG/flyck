internal import Foundation
internal import NitroModules
internal import UIKit

/// `UIPasteboard`. Reading text another app copied makes iOS show its paste prompt, so the module
/// reads only inside `get()`. `hasText()` and the change callback never read contents.
final class HybridClipboard: HybridClipboardSpec {
  var onChange: (any Callback<(), Void>)? {
    didSet { observe() }
  }
  private var observers: [NSObjectProtocol] = []
  private var lastChangeCount = UIPasteboard.general.changeCount

  private func notify() {
    try? onChange?.callSync(())
  }

  private func observe() {
    observers.forEach(NotificationCenter.default.removeObserver)
    observers = []
    guard onChange != nil else { return }
    lastChangeCount = UIPasteboard.general.changeCount
    // Changes made inside the app arrive as a notification.
    observers.append(
      NotificationCenter.default.addObserver(forName: UIPasteboard.changedNotification, object: nil, queue: .main) {
        [weak self] _ in
        self?.lastChangeCount = UIPasteboard.general.changeCount
        self?.notify()
      })
    // Text copied in another app sends nothing, so the change count is compared on return.
    observers.append(
      NotificationCenter.default.addObserver(forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main) {
        [weak self] _ in
        guard let self, UIPasteboard.general.changeCount != self.lastChangeCount else { return }
        self.lastChangeCount = UIPasteboard.general.changeCount
        self.notify()
      })
  }

  deinit {
    observers.forEach(NotificationCenter.default.removeObserver)
  }

  func set(text: String) throws {
    UIPasteboard.general.string = text
  }

  func get() throws -> any Promise<String?> {
    .async {
      await MainActor.run { UIPasteboard.general.hasStrings ? UIPasteboard.general.string : nil }
    }
  }

  func hasText() throws -> Bool {
    UIPasteboard.general.hasStrings
  }
}

internal import Foundation
internal import NitroModules

final class HybridDurableStore: HybridDurableStoreSpec {
  private let defaults = UserDefaults(suiteName: "nitro-router.durable") ?? .standard

  func getItem(key: String) throws -> String? {
    defaults.string(forKey: key)
  }

  func setItem(key: String, value: String) throws {
    defaults.set(value, forKey: key)
  }

  func removeItem(key: String) throws {
    defaults.removeObject(forKey: key)
  }
}

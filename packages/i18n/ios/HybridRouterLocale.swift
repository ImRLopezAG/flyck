internal import Foundation
internal import NitroModules

/// The per-app language. iOS keeps it as the app's own `AppleLanguages` default, which the
/// Settings app's per-app Language row writes too, ahead of the system's preferred languages.
final class HybridRouterLocale: HybridRouterLocaleSpec {
  private static let key = "AppleLanguages"

  func languages() throws -> [String] {
    UserDefaults.standard.stringArray(forKey: Self.key) ?? Locale.preferredLanguages
  }

  func setLanguage(tag: String) throws {
    UserDefaults.standard.set([tag], forKey: Self.key)
  }
}

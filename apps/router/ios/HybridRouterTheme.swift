internal import Foundation
internal import NitroModules
internal import UIKit

/// Resolves `UIColor` system colours by name for the theme, and keeps the colour scheme choice.
final class HybridRouterTheme: HybridRouterThemeSpec {
  private static let schemeKey = "nitro-router.colorScheme"

  func systemColors(names: [String], dark: Bool, dynamic: Bool) throws -> [Double] {
    let traits = UITraitCollection(userInterfaceStyle: dark ? .dark : .light)
    // The class object, so selectors reach UIColor's class properties.
    let colorClass: AnyObject = UIColor.self
    let srgb = CGColorSpace(name: CGColorSpace.sRGB)!
    return names.map { name in
      // Swift's `systemBlue` is Objective-C's `systemBlueColor`; only argument-less class properties.
      let selector = NSSelectorFromString("\(name)Color")
      guard name.isEmpty == false, name.contains(":") == false, colorClass.responds(to: selector),
        let color = colorClass.perform(selector)?.takeUnretainedValue() as? UIColor,
        let components = color.resolvedColor(with: traits).cgColor.converted(to: srgb, intent: .defaultIntent, options: nil)?.components,
        components.count == 4
      else { return -1 }
      let channel = { (value: CGFloat) in UInt32((min(max(value, 0), 1) * 255).rounded()) }
      return Double(channel(components[0]) << 24 | channel(components[1]) << 16 | channel(components[2]) << 8 | channel(components[3]))
    }
  }

  /// iOS controls follow the system's own dynamic colours, so there is nothing to apply.
  func applyControlTheme(primary: Double, dynamic: Bool, dark: Bool) throws -> [Double] {
    []
  }

  func storedColorScheme() throws -> String {
    UserDefaults.standard.string(forKey: Self.schemeKey) ?? "system"
  }

  func storeColorScheme(scheme: String) throws {
    UserDefaults.standard.set(scheme, forKey: Self.schemeKey)
  }
}

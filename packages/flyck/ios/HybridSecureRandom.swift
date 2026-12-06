public import Foundation
internal import NitroModules
internal import Security

/// Cryptographically secure random bytes from the system generator.
public enum SecureRandom {
  public struct Failure: Error, CustomStringConvertible {
    public let status: OSStatus
    public var description: String { "SecRandomCopyBytes failed (\(status))." }
  }

  public static func bytes(_ count: Int) throws -> [UInt8] {
    var bytes = [UInt8](repeating: 0, count: count)
    let status = SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes)
    guard status == errSecSuccess else { throw Failure(status: status) }
    return bytes
  }
}

final class HybridSecureRandom: HybridSecureRandomSpec {
  func getRandomBytes(length: Double) throws -> [Double] {
    guard length >= 0, length <= 65_536 else { throw RuntimeError("SecureRandom: length must be 0...65536.") }
    do {
      return try SecureRandom.bytes(Int(length)).map(Double.init)
    } catch {
      throw RuntimeError("SecureRandom: \(error).")
    }
  }
}

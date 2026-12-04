internal import Foundation
internal import NitroModules
internal import Security

final class HybridSecureRandom: HybridSecureRandomSpec {
  func getRandomBytes(length: Double) throws -> [Double] {
    guard length >= 0, length <= 65_536 else { throw RuntimeError("SecureRandom: length must be 0...65536.") }
    var bytes = [UInt8](repeating: 0, count: Int(length))
    let status = SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes)
    guard status == errSecSuccess else { throw RuntimeError("SecureRandom: SecRandomCopyBytes failed (\(status)).") }
    return bytes.map(Double.init)
  }
}

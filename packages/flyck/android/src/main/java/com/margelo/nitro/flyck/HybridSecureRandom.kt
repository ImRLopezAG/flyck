package com.margelo.nitro.flyck

/** Cryptographically secure random bytes from the system generator. */
object SecureRandom {
  private val random = java.security.SecureRandom()

  fun bytes(count: Int): ByteArray = ByteArray(count).also(random::nextBytes)
}

class HybridSecureRandom : HybridSecureRandomSpec() {
  override fun getRandomBytes(length: Double): DoubleArray {
    require(length >= 0 && length <= 65_536) { "SecureRandom: length must be 0...65536." }
    val bytes = SecureRandom.bytes(length.toInt())
    return DoubleArray(bytes.size) { (bytes[it].toInt() and 0xff).toDouble() }
  }

  companion object : HybridSecureRandomSpec.Companion {
    override fun constructor() = HybridSecureRandom()
  }
}

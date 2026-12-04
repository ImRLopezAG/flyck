package com.margelo.nitro.nitrorouter

import java.security.SecureRandom

class HybridSecureRandom : HybridSecureRandomSpec() {
  override fun getRandomBytes(length: Double): DoubleArray {
    require(length >= 0 && length <= 65_536) { "SecureRandom: length must be 0...65536." }
    val bytes = ByteArray(length.toInt())
    random.nextBytes(bytes)
    return DoubleArray(bytes.size) { (bytes[it].toInt() and 0xff).toDouble() }
  }

  companion object : HybridSecureRandomSpec.Companion {
    private val random = SecureRandom()

    override fun constructor() = HybridSecureRandom()
  }
}

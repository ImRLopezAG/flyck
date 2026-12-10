package com.margelo.nitro.flyck_updates

import java.math.BigInteger
import java.security.MessageDigest

/**
 * Ed25519 signature verification (RFC 8032 §5.1.7), for Android versions before API 33 whose JCA
 * has no Ed25519. It verifies public data only, so it need not run in constant time.
 */
internal object Ed25519 {
  private val P: BigInteger = BigInteger.ONE.shiftLeft(255).subtract(BigInteger.valueOf(19))
  private val L: BigInteger = BigInteger.ONE.shiftLeft(252).add(BigInteger("27742317777372353535851937790883648493"))
  private val D: BigInteger = BigInteger.valueOf(-121665).multiply(BigInteger.valueOf(121666).modInverse(P)).mod(P)
  private val SQRT_M1: BigInteger = BigInteger.valueOf(2).modPow(P.subtract(BigInteger.ONE).shiftRight(2), P)

  private class Point(val x: BigInteger, val y: BigInteger)

  private val ZERO = Point(BigInteger.ZERO, BigInteger.ONE)
  private val BASE: Point = run {
    val y = BigInteger.valueOf(4).multiply(BigInteger.valueOf(5).modInverse(P)).mod(P)
    Point(recoverX(y, 0)!!, y)
  }

  private fun add(a: Point, b: Point): Point {
    val xx = a.x.multiply(b.x).mod(P)
    val yy = a.y.multiply(b.y).mod(P)
    val dxy = D.multiply(xx).multiply(yy).mod(P)
    val x = a.x.multiply(b.y).add(b.x.multiply(a.y)).multiply(BigInteger.ONE.add(dxy).modInverse(P)).mod(P)
    val y = yy.add(xx).multiply(BigInteger.ONE.subtract(dxy).mod(P).modInverse(P)).mod(P)
    return Point(x, y)
  }

  private fun multiply(point: Point, scalar: BigInteger): Point {
    var result = ZERO
    var addend = point
    for (bit in 0 until scalar.bitLength()) {
      if (scalar.testBit(bit)) result = add(result, addend)
      addend = add(addend, addend)
    }
    return result
  }

  private fun recoverX(y: BigInteger, sign: Int): BigInteger? {
    if (y >= P) return null
    val y2 = y.multiply(y).mod(P)
    val x2 = y2.subtract(BigInteger.ONE).multiply(D.multiply(y2).add(BigInteger.ONE).modInverse(P)).mod(P)
    if (x2.signum() == 0) return if (sign == 0) BigInteger.ZERO else null
    var x = x2.modPow(P.add(BigInteger.valueOf(3)).shiftRight(3), P)
    if (x.multiply(x).subtract(x2).mod(P).signum() != 0) x = x.multiply(SQRT_M1).mod(P)
    if (x.multiply(x).subtract(x2).mod(P).signum() != 0) return null
    if (x.testBit(0) != (sign == 1)) x = P.subtract(x)
    return x
  }

  private fun littleEndian(bytes: ByteArray): BigInteger = BigInteger(1, bytes.reversedArray())

  private fun decode(bytes: ByteArray): Point? {
    if (bytes.size != 32) return null
    val sign = (bytes[31].toInt() shr 7) and 1
    val copy = bytes.copyOf()
    copy[31] = (copy[31].toInt() and 0x7f).toByte()
    val y = littleEndian(copy)
    val x = recoverX(y, sign) ?: return null
    return Point(x, y)
  }

  private fun same(a: Point, b: Point) = a.x == b.x && a.y == b.y

  fun verify(signature: ByteArray, message: ByteArray, publicKey: ByteArray): Boolean {
    if (signature.size != 64 || publicKey.size != 32) return false
    val a = decode(publicKey) ?: return false
    val rBytes = signature.copyOfRange(0, 32)
    val r = decode(rBytes) ?: return false
    val s = littleEndian(signature.copyOfRange(32, 64))
    if (s >= L) return false
    val digest = MessageDigest.getInstance("SHA-512")
    digest.update(rBytes)
    digest.update(publicKey)
    digest.update(message)
    val h = littleEndian(digest.digest()).mod(L)
    return same(multiply(BASE, s), add(r, multiply(a, h)))
  }
}

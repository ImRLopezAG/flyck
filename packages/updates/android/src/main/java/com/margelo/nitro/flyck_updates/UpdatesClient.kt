package com.margelo.nitro.flyck_updates

import android.os.Build
import android.util.Base64
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.net.HttpURLConnection
import java.net.URI
import java.net.URL
import java.security.KeyFactory
import java.security.Signature
import java.security.spec.X509EncodedKeySpec

internal class UpdatesException(message: String) : Exception(message)

internal class VerifiedManifest(
  val schemaVersion: String?,
  val id: String,
  val runtimeVersion: String,
  val createdAt: String,
  val launchAssetHash: String,
  val launchAssetUrl: String,
  val metadataJson: String,
)

private class Response(val status: Int, val headers: Map<String, String>, val body: ByteArray)

/** Reads manifests in Flyck's static layout and from Expo Updates protocol servers. */
internal class UpdatesClient(private val config: UpdatesConfig) {
  private fun get(url: String, headers: Map<String, String>): Response {
    val connection = URL(url).openConnection() as HttpURLConnection
    try {
      connection.connectTimeout = 15_000
      connection.readTimeout = 60_000
      connection.useCaches = false
      for ((name, value) in headers) connection.setRequestProperty(name, value)
      val status = connection.responseCode
      val stream = if (status >= 400) connection.errorStream else connection.inputStream
      val body = stream?.use { input ->
        val output = ByteArrayOutputStream()
        input.copyTo(output)
        output.toByteArray()
      } ?: ByteArray(0)
      val responseHeaders = mutableMapOf<String, String>()
      for ((name, values) in connection.headerFields) {
        if (name != null && values.isNotEmpty()) responseHeaders[name.lowercase()] = values.joinToString(",")
      }
      return Response(status, responseHeaders, body)
    } finally {
      connection.disconnect()
    }
  }

  /** The verified manifest, or null when the server has no update for this runtime version. */
  fun fetchManifest(url: String, headers: Map<String, String>): VerifiedManifest? {
    val request = mutableMapOf(
      "expo-protocol-version" to "1",
      "expo-platform" to "android",
      "expo-runtime-version" to config.runtimeVersion,
      "accept" to "application/expo+json;q=0.9, application/json;q=0.8, multipart/mixed;q=0.7",
    )
    if (config.publicKey != null) request["expo-expect-signature"] = "sig, keyid=\"main\", alg=\"ed25519\""
    request.putAll(headers)
    val response = get(url, request)
    // A static host has no manifest for a runtime version nothing was published for.
    if (response.status == 204 || response.status == 404) return null
    if (response.status !in 200..299) throw UpdatesException("The manifest request failed with status ${response.status}.")

    var body = response.body
    var signature = response.headers["flyck-signature"] ?: response.headers["expo-signature"]
    val contentType = response.headers["content-type"] ?: ""
    if (contentType.lowercase().startsWith("multipart/")) {
      val boundary = Multipart.boundary(contentType) ?: throw UpdatesException("The multipart manifest has no boundary.")
      val parts = Multipart.parse(body, boundary)
      val manifest = parts.firstOrNull { it.name == "manifest" } ?: return null
      body = manifest.body
      signature = manifest.headers["flyck-signature"] ?: manifest.headers["expo-signature"] ?: signature
    }

    config.publicKey?.let { key ->
      if (signature == null) signature = fetchSignatureFile(url, headers)
      val bytes = signature?.let(::parseSignature)
        ?: throw UpdatesException("The manifest is not signed with an ed25519 key, and this app requires a signature.")
      if (!verify(bytes, body, key)) throw UpdatesException("The manifest's signature does not match the app's public key.")
    }
    return parse(body, url)
  }

  /** A static host cannot set headers, so the signature sits next to the manifest as `<name>.sig`. */
  private fun fetchSignatureFile(url: String, headers: Map<String, String>): String? {
    val uri = URI(url)
    val sig = URI(uri.scheme, uri.authority, uri.path + ".sig", uri.query, null).toString()
    val response = get(sig, headers)
    return if (response.status in 200..299) String(response.body, Charsets.UTF_8) else null
  }

  private fun parse(body: ByteArray, url: String): VerifiedManifest {
    val json = runCatching { JSONObject(String(body, Charsets.UTF_8)) }.getOrNull()
      ?: throw UpdatesException("The manifest is not a JSON object.")
    val id = json.optString("id")
    val runtimeVersion = json.optString("runtimeVersion")
    val launch = json.optJSONObject("launchAsset")
    val hash = launch?.optString("hash").orEmpty()
    val asset = launch?.optString("url").orEmpty()
    if (id == "." || id == ".." || !Regex("^[A-Za-z0-9._-]+$").matches(id) || runtimeVersion.isEmpty() || hash.isEmpty() || asset.isEmpty()) {
      throw UpdatesException("The manifest lacks id, runtimeVersion or launchAsset.url and hash.")
    }
    val metadata = JSONObject()
    json.opt("metadata")?.let { metadata.put("metadata", it) }
    json.opt("extra")?.let { metadata.put("extra", it) }
    val schema = json.opt("schemaVersion")
    if (schema != null && schema !is String) throw UpdatesException("Invalid schemaVersion")
    return VerifiedManifest(schema, id, runtimeVersion, json.optString("createdAt"), hash, URL(URL(url), asset).toString(), metadata.toString())
  }

  /** Downloads the launch asset and checks its SHA-256 against the signed manifest. */
  fun download(manifest: VerifiedManifest, headers: Map<String, String>): ByteArray {
    val response = get(manifest.launchAssetUrl, headers)
    if (response.status !in 200..299) throw UpdatesException("Downloading the update's bundle failed with status ${response.status}.")
    if (UpdatesStore.sha256Base64Url(response.body) != manifest.launchAssetHash) {
      throw UpdatesException("The downloaded bundle's SHA-256 does not match the manifest.")
    }
    return response.body
  }

  companion object {
    /** The signature in a `sig="…", keyid="…", alg="ed25519"` header, or a bare base64 value. */
    fun parseSignature(header: String): ByteArray? {
      val trimmed = header.trim()
      val fields = mutableMapOf<String, String>()
      for (part in trimmed.split(",")) {
        val pair = part.split("=", limit = 2).map { it.trim() }
        if (pair.size == 2) fields[pair[0]] = pair[1].trim('"')
      }
      fields["alg"]?.let { if (it != "ed25519") return null }
      return runCatching { Base64.decode(fields["sig"] ?: trimmed, Base64.DEFAULT) }.getOrNull()
    }

    /** The platform's Ed25519 from API 33, else the bundled implementation. */
    fun verify(signature: ByteArray, message: ByteArray, publicKey: ByteArray): Boolean {
      if (Build.VERSION.SDK_INT >= 33) {
        val platform = runCatching {
          // An Ed25519 SubjectPublicKeyInfo is this fixed prefix and the 32 key bytes.
          val prefix = byteArrayOf(0x30, 0x2a, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x03, 0x21, 0x00)
          val key = KeyFactory.getInstance("Ed25519").generatePublic(X509EncodedKeySpec(prefix + publicKey))
          Signature.getInstance("Ed25519").run {
            initVerify(key)
            update(message)
            verify(signature)
          }
        }
        val fallback = Ed25519.verify(signature, message, publicKey)
        // Both must agree, so devices with the platform implementation also prove the fallback.
        platform.getOrNull()?.let { verdict ->
          if (verdict != fallback) android.util.Log.e("FlyckUpdates", "Ed25519 implementations disagree; rejecting.")
          return verdict && fallback
        }
        return fallback
      }
      return Ed25519.verify(signature, message, publicKey)
    }
  }
}

/** Just enough of RFC 2046 multipart to read an Expo Updates response. */
internal object Multipart {
  class Part(val headers: Map<String, String>, val body: ByteArray) {
    val name: String?
      get() = headers["content-disposition"]?.let { Regex("name=\"([^\"]*)\"").find(it)?.groupValues?.get(1) }
  }

  fun boundary(contentType: String): String? =
    Regex("boundary=\"?([^\";]+)\"?").find(contentType)?.groupValues?.get(1)?.trim()

  private fun indexOf(data: ByteArray, needle: ByteArray, from: Int): Int {
    outer@ for (i in from..data.size - needle.size) {
      for (j in needle.indices) if (data[i + j] != needle[j]) continue@outer
      return i
    }
    return -1
  }

  fun parse(data: ByteArray, boundary: String): List<Part> {
    val delimiter = "--$boundary".toByteArray()
    val separator = "\r\n\r\n".toByteArray()
    val positions = mutableListOf<Int>()
    var at = indexOf(data, delimiter, 0)
    while (at >= 0) {
      positions.add(at)
      at = indexOf(data, delimiter, at + delimiter.size)
    }
    val parts = mutableListOf<Part>()
    for (k in 0 until positions.size - 1) {
      var start = positions[k] + delimiter.size
      var end = positions[k + 1]
      if (end - start >= 2 && data[start] == '\r'.code.toByte() && data[start + 1] == '\n'.code.toByte()) start += 2
      if (end - start >= 2 && data[end - 2] == '\r'.code.toByte() && data[end - 1] == '\n'.code.toByte()) end -= 2
      val chunk = data.copyOfRange(start, end)
      val split = indexOf(chunk, separator, 0)
      if (split < 0) continue
      val headers = mutableMapOf<String, String>()
      for (line in String(chunk, 0, split, Charsets.UTF_8).split("\r\n")) {
        val colon = line.indexOf(':')
        if (colon > 0) headers[line.substring(0, colon).trim().lowercase()] = line.substring(colon + 1).trim()
      }
      parts.add(Part(headers, chunk.copyOfRange(split + separator.size, chunk.size)))
    }
    return parts
  }
}

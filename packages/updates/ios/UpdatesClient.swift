internal import Foundation

struct UpdatesError: LocalizedError {
  let message: String
  var errorDescription: String? { message }
}

/// A manifest whose signature, if required, checked out.
struct VerifiedManifest {
  let schemaVersion: String?
  let id: String
  let runtimeVersion: String
  let createdAt: String
  let launchAssetHash: String
  let launchAssetURL: URL
  let metadataJSON: String
}

/// The outcome of a check, before the store decides whether the update is new.
enum ManifestResponse {
  case noUpdate
  case manifest(VerifiedManifest)
}

/// Reads manifests in Flyck's static layout and from Expo Updates protocol servers.
struct UpdatesClient {
  let config: UpdatesConfig
  let session: URLSession = .shared

  func fetchManifest(from url: URL, headers: [String: String]) async throws -> ManifestResponse {
    var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData)
    request.setValue("1", forHTTPHeaderField: "expo-protocol-version")
    request.setValue("ios", forHTTPHeaderField: "expo-platform")
    request.setValue(config.runtimeVersion, forHTTPHeaderField: "expo-runtime-version")
    request.setValue(
      "application/expo+json;q=0.9, application/json;q=0.8, multipart/mixed;q=0.7", forHTTPHeaderField: "accept")
    if config.publicKey != nil { request.setValue("sig, keyid=\"main\", alg=\"ed25519\"", forHTTPHeaderField: "expo-expect-signature") }
    for (name, value) in headers { request.setValue(value, forHTTPHeaderField: name) }

    let (data, response) = try await session.data(for: request)
    guard let http = response as? HTTPURLResponse else { throw UpdatesError(message: "The manifest response is not HTTP.") }
    // A static host has no manifest for a runtime version nothing was published for.
    if http.statusCode == 204 || http.statusCode == 404 { return .noUpdate }
    guard (200..<300).contains(http.statusCode) else {
      throw UpdatesError(message: "The manifest request failed with status \(http.statusCode).")
    }

    var body = data
    var signatureHeader = http.value(forHTTPHeaderField: "flyck-signature") ?? http.value(forHTTPHeaderField: "expo-signature")
    let contentType = http.value(forHTTPHeaderField: "content-type") ?? ""
    if contentType.lowercased().hasPrefix("multipart/") {
      guard let boundary = Multipart.boundary(contentType) else { throw UpdatesError(message: "The multipart manifest has no boundary.") }
      let parts = Multipart.parse(data, boundary: boundary)
      if parts.contains(where: { $0.name == "directive" }) && !parts.contains(where: { $0.name == "manifest" }) {
        return .noUpdate
      }
      guard let part = parts.first(where: { $0.name == "manifest" }) else { return .noUpdate }
      body = part.body
      signatureHeader = part.headers["flyck-signature"] ?? part.headers["expo-signature"] ?? signatureHeader
    }

    if let key = config.publicKey {
      if signatureHeader == nil { signatureHeader = try await fetchSignatureFile(for: url, headers: headers) }
      guard let header = signatureHeader, let signature = UpdatesCrypto.parseSignature(header) else {
        throw UpdatesError(message: "The manifest is not signed with an ed25519 key, and this app requires a signature.")
      }
      guard UpdatesCrypto.verify(signature: signature, message: body, publicKey: key) else {
        throw UpdatesError(message: "The manifest's signature does not match the app's public key.")
      }
    }
    return .manifest(try parse(body, relativeTo: url))
  }

  /// A static host cannot set headers, so the signature sits next to the manifest as `<name>.sig`.
  private func fetchSignatureFile(for url: URL, headers: [String: String]) async throws -> String? {
    guard var components = URLComponents(url: url, resolvingAgainstBaseURL: false) else { return nil }
    components.path += ".sig"
    guard let sigURL = components.url else { return nil }
    var request = URLRequest(url: sigURL, cachePolicy: .reloadIgnoringLocalCacheData)
    for (name, value) in headers { request.setValue(value, forHTTPHeaderField: name) }
    let (data, response) = try await session.data(for: request)
    guard let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode) else { return nil }
    return String(data: data, encoding: .utf8)
  }

  private func parse(_ body: Data, relativeTo url: URL) throws -> VerifiedManifest {
    guard let json = try JSONSerialization.jsonObject(with: body) as? [String: Any] else {
      throw UpdatesError(message: "The manifest is not a JSON object.")
    }
    guard let id = json["id"] as? String, !id.isEmpty, id != ".", id != "..", id.range(of: "^[A-Za-z0-9._-]+$", options: .regularExpression) != nil,
      let runtimeVersion = json["runtimeVersion"] as? String,
      let launch = json["launchAsset"] as? [String: Any],
      let hash = launch["hash"] as? String,
      let assetString = launch["url"] as? String,
      let assetURL = URL(string: assetString, relativeTo: url)?.absoluteURL
    else { throw UpdatesError(message: "The manifest lacks id, runtimeVersion or launchAsset.url and hash.") }
    var metadata: [String: Any] = [:]
    if let value = json["metadata"] { metadata["metadata"] = value }
    if let value = json["extra"] { metadata["extra"] = value }
    let metadataData = (try? JSONSerialization.data(withJSONObject: metadata)) ?? Data("{}".utf8)
    if let schema = json["schemaVersion"], !(schema is String) { throw UpdatesError(message: "Invalid schemaVersion") }
    return VerifiedManifest(
      schemaVersion: json["schemaVersion"] as? String,
      id: id,
      runtimeVersion: runtimeVersion,
      createdAt: json["createdAt"] as? String ?? "",
      launchAssetHash: hash,
      launchAssetURL: assetURL,
      metadataJSON: String(data: metadataData, encoding: .utf8) ?? "{}"
    )
  }

  /// Downloads the launch asset and checks its SHA-256 against the signed manifest.
  func download(_ manifest: VerifiedManifest, headers: [String: String]) async throws -> Data {
    var request = URLRequest(url: manifest.launchAssetURL, cachePolicy: .reloadIgnoringLocalCacheData)
    for (name, value) in headers { request.setValue(value, forHTTPHeaderField: name) }
    let (data, response) = try await session.data(for: request)
    guard let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode) else {
      throw UpdatesError(message: "Downloading the update's bundle failed.")
    }
    guard UpdatesCrypto.sha256Base64URL(data) == manifest.launchAssetHash else {
      throw UpdatesError(message: "The downloaded bundle's SHA-256 does not match the manifest.")
    }
    return data
  }
}

/// Just enough of RFC 2046 multipart to read an Expo Updates response.
enum Multipart {
  struct Part {
    let headers: [String: String]
    let body: Data
    var name: String? {
      guard let disposition = headers["content-disposition"],
        let range = disposition.range(of: "name=\"")
      else { return nil }
      return String(disposition[range.upperBound...].prefix { $0 != "\"" })
    }
  }

  static func boundary(_ contentType: String) -> String? {
    guard let range = contentType.range(of: "boundary=") else { return nil }
    return String(contentType[range.upperBound...].prefix { $0 != ";" })
      .trimmingCharacters(in: CharacterSet(charactersIn: "\" "))
  }

  static func parse(_ data: Data, boundary: String) -> [Part] {
    let delimiter = Data("--\(boundary)".utf8)
    let separator = Data("\r\n\r\n".utf8)
    var parts: [Part] = []
    var chunks: [Data] = []
    var start = data.startIndex
    while let range = data.range(of: delimiter, in: start..<data.endIndex) {
      chunks.append(data[start..<range.lowerBound])
      start = range.upperBound
    }
    for chunk in chunks.dropFirst() {
      var part = Data(chunk)
      if part.starts(with: Data("\r\n".utf8)) { part = part.dropFirst(2) }
      if part.suffix(2) == Data("\r\n".utf8) { part = part.dropLast(2) }
      guard let split = part.range(of: separator) else { continue }
      let headerText = String(data: part[part.startIndex..<split.lowerBound], encoding: .utf8) ?? ""
      var headers: [String: String] = [:]
      for line in headerText.components(separatedBy: "\r\n") {
        guard let colon = line.firstIndex(of: ":") else { continue }
        headers[line[..<colon].lowercased().trimmingCharacters(in: .whitespaces)] =
          line[line.index(after: colon)...].trimmingCharacters(in: .whitespaces)
      }
      parts.append(Part(headers: headers, body: Data(part[split.upperBound...])))
    }
    return parts
  }
}

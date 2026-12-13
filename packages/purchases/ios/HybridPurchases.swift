internal import Foundation
internal import NitroModules
internal import StoreKit
internal import UIKit

/// StoreKit verifies the transaction's JWS and certificate chain before `.verified` is produced.
private actor PurchaseStore {
  static let shared = PurchaseStore()
  var catalog: [String: String] = [:]
  var unfinished: [String: StoreKit.Transaction] = [:]
  var listeners: [UUID: () -> Void] = [:]
  var updates: Task<Void, Never>?

  func configure(_ json: String) throws {
    catalog = try JSONDecoder().decode([String: String].self, from: Data(json.utf8))
    if updates == nil {
      updates = Task { [weak self] in
        for await _ in StoreKit.Transaction.updates {
          guard let self else { return }
          await self.changed()
        }
      }
    }
  }
  func changed() { for callback in listeners.values { callback() } }
  func add(_ id: UUID, _ callback: @escaping () -> Void) { listeners[id] = callback }
  func remove(_ id: UUID) { listeners.removeValue(forKey: id) }
  func encode(_ value: Any) throws -> String {
    String(decoding: try JSONSerialization.data(withJSONObject: value), as: UTF8.self)
  }
  func describe(_ result: VerificationResult<StoreKit.Transaction>) -> [String: Any] {
    let transaction: StoreKit.Transaction
    let verified: Bool
    switch result {
    case .verified(let value): transaction = value; verified = true
    case .unverified(let value, _): transaction = value; verified = false
    }
    unfinished[String(transaction.id)] = transaction
    var record: [String: Any] = [
      "id": String(transaction.id), "productId": transaction.productID,
      "receipt": result.jwsRepresentation, "verified": verified,
      "revoked": transaction.revocationDate != nil,
    ]
    if let expiry = transaction.expirationDate { record["expiresAt"] = expiry.timeIntervalSince1970 * 1000 }
    return record
  }
  func ownership() async -> [[String: Any]] {
    var records: [[String: Any]] = []
    for await result in StoreKit.Transaction.currentEntitlements {
      let record = describe(result)
      if let id = record["productId"] as? String, catalog[id] != nil { records.append(record) }
    }
    // Consumables are not current entitlements, but unfinished deliveries must survive a restart.
    for await result in StoreKit.Transaction.unfinished {
      let record = describe(result)
      if let id = record["productId"] as? String, catalog[id] == "consumable" { records.append(record) }
    }
    return records
  }
  func products(_ ids: [String]) async throws -> String {
    let products = try await Product.products(for: ids.filter { catalog[$0] != nil })
    return try encode(products.map { product in
      ["id": product.id, "title": product.displayName, "description": product.description,
       "price": product.displayPrice, "currency": product.priceFormatStyle.currencyCode]
    })
  }
  func buy(_ id: String) async throws -> String {
    guard catalog[id] != nil, let product = try await Product.products(for: [id]).first else {
      throw RuntimeError("Unknown purchase product: \(id)")
    }
    // An approved pending purchase or interrupted delivery remains unfinished until buy resumes it.
    if catalog[id] == "consumable" {
      let records = await ownership()
      if records.contains(where: { ($0["productId"] as? String) == id }) {
        return try encode(["status": "purchased", "transactions": records])
      }
    }
    switch try await product.purchase() {
    case .success(let result):
      let purchased = describe(result)
      var records = await ownership()
      if !records.contains(where: { ($0["id"] as? String) == (purchased["id"] as? String) }) { records.append(purchased) }
      return try encode(["status": "purchased", "transactions": records])
    case .pending: return try encode(["status": "pending", "transactions": []])
    case .userCancelled: return try encode(["status": "cancelled", "transactions": []])
    @unknown default: throw RuntimeError("Unknown StoreKit purchase result")
    }
  }
  func current() async throws -> String { try encode(await ownership()) }
  func restore() async throws -> String { try await AppStore.sync(); return try await current() }
  func finish(_ id: String) async {
    guard let transaction = unfinished.removeValue(forKey: id) else { return }
    await transaction.finish()
  }
}

final class HybridPurchases: HybridPurchasesSpec {
  private let listenerLock = NSLock()
  private var listenerIds: Set<UUID> = []

  /// The runtime that made this object released it (a reload, or a restart): its listeners can't
  /// be called any more, so they leave the shared store. The next runtime adds its own.
  deinit {
    let ids = listenerIds
    Task { for id in ids { await PurchaseStore.shared.remove(id) } }
  }

  func configure(catalog: String, externalVerification: Bool) throws {
    // Configuration precedes every operation on this object, even when the actor is first created.
    configuration = Task { try await PurchaseStore.shared.configure(catalog) }
  }
  private var configuration: Task<Void, Error>?
  private func configured() async throws { try await configuration?.value }
  func products(ids: [String]) throws -> any Promise<String> {
    .async { try await self.configured(); return try await PurchaseStore.shared.products(ids) }
  }
  func buy(id: String) throws -> any Promise<String> {
    .async { try await self.configured(); return try await PurchaseStore.shared.buy(id) }
  }
  func current() throws -> any Promise<String> {
    .async { try await self.configured(); return try await PurchaseStore.shared.current() }
  }
  func restore() throws -> any Promise<String> {
    .async { try await self.configured(); return try await PurchaseStore.shared.restore() }
  }
  func finish(id: String) throws -> any Promise<Void> {
    .async { await PurchaseStore.shared.finish(id) }
  }
  func manageSubscriptions() throws -> any Promise<Void> {
    .async {
      try await Task { @MainActor in
        guard let scene = UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene }).first(where: { $0.activationState == .foregroundActive }) else {
          throw RuntimeError("No foreground scene for subscriptions")
        }
        try await AppStore.showManageSubscriptions(in: scene)
      }.value
    }
  }
  func addListener(changed: any Callback<(), Void>) throws -> PurchasesSubscription {
    let id = UUID()
    listenerLock.lock()
    listenerIds.insert(id)
    listenerLock.unlock()
    let registration = Task { await PurchaseStore.shared.add(id) { changed.callAndForget() } }
    return PurchasesSubscription(remove: .native { Task { await registration.value; await PurchaseStore.shared.remove(id) } })
  }
}

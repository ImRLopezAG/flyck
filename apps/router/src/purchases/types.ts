import type { Register } from "../router/register";

export type ProductType = "subscription" | "nonConsumable" | "consumable";
export type PurchaseStatus = "purchased" | "pending" | "cancelled";
export interface StoreProduct {
  id: string;
  title: string;
  description: string;
  price: string;
  currency: string;
}
/** A store-signed receipt. Never send it to telemetry or logs. */
export interface PurchaseTransaction {
  id: string;
  productId: string;
  receipt: string;
  verified: boolean;
  expiresAt?: number;
  revoked?: boolean;
}
export interface PurchasesOptions {
  products: Readonly<Record<string, ProductType>>;
  entitlements: Readonly<Record<string, readonly string[]>>;
  /** The app's backend must validate signature, app identity, ownership, expiry and revocation. */
  verify?: (transaction: PurchaseTransaction) => Promise<boolean>;
  /**
   * Durably fulfil consumables before they are finished. Required to buy consumables.
   * May run again after a crash or failed finish: credit and deduplicate by transaction ID
   * atomically. Reject on failure so the store can offer the transaction again.
   */
  deliver?: (transaction: PurchaseTransaction) => Promise<void>;
}
/** Public boundary for a later purchases service; the alpha ships only the native adapter. */
export interface PurchasesAdapter {
  products(ids: readonly string[]): Promise<StoreProduct[]>;
  buy(id: string): Promise<{ status: PurchaseStatus; transactions: PurchaseTransaction[] }>;
  current(): Promise<PurchaseTransaction[]>;
  restore(): Promise<PurchaseTransaction[]>;
  /** Acknowledge/finish after verification and durable delivery; consumables are consumed here. */
  finish: (id: string) => Promise<void>;
  manageSubscriptions(): Promise<void>;
  subscribe(changed: () => void): () => void;
}
export type RegisteredPurchases = Register extends { purchases: infer T extends PurchasesOptions }
  ? T
  : PurchasesOptions;
export type ProductId = Extract<keyof RegisteredPurchases["products"], string>;
export type EntitlementName = Extract<keyof RegisteredPurchases["entitlements"], string>;
/** Retains literal product and entitlement names for `Register.purchases`. */
export function definePurchases<
  const P extends Readonly<Record<string, ProductType>>,
  const E extends Readonly<Record<string, readonly (keyof P & string)[]>>,
>(options: {
  products: P;
  entitlements: E;
  verify?: PurchasesOptions["verify"];
  deliver?: PurchasesOptions["deliver"];
}) {
  return options;
}

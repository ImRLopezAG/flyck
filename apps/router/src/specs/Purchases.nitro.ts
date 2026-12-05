import { Android, iOS, type HybridObject } from "nitro-core";
export * from "#nitro/Purchases";
export interface PurchasesSubscription {
  remove: () => void;
}
/** JSON payloads carry store receipts without loss of 64-bit transaction identifiers. */
@Android({ language: "kotlin", implementation: { className: "HybridPurchases" } })
@iOS({ language: "swift", implementation: { className: "HybridPurchases" } })
export declare class Purchases extends HybridObject {
  public constructor();
  configure(catalog: string, externalVerification: boolean): void;
  products(ids: string[]): Promise<string>;
  buy(id: string): Promise<string>;
  current(): Promise<string>;
  restore(): Promise<string>;
  finish(id: string): Promise<void>;
  manageSubscriptions(): Promise<void>;
  addListener(changed: () => void): PurchasesSubscription;
}

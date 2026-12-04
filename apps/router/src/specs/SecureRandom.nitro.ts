import { Android, iOS, type HybridObject } from "nitro-core";

export * from "#nitro/SecureRandom";

/**
 * Cryptographically secure random bytes from `SecRandomCopyBytes` on iOS and `SecureRandom` on
 * Android. The Nitro UI runtime has no `crypto.getRandomValues`, which libraries such as
 * TanStack DB need for ids.
 */
@Android({
  language: "kotlin",
  implementation: { className: "HybridSecureRandom" },
})
@iOS({
  language: "swift",
  implementation: { className: "HybridSecureRandom" },
})
export declare class SecureRandom extends HybridObject {
  public constructor();
  /** `length` random bytes, each 0–255. */
  getRandomBytes(length: number): number[];
}

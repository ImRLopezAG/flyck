import { Android, iOS, type HybridObject } from "nitro-core";

export * from "#nitro/Review";

/**
 * Asks the system to show its review prompt: `AppStore.requestReview(in:)` on iOS and Play In-App
 * Review on Android. The system decides whether the prompt appears, and does not say.
 */
@Android({
  language: "kotlin",
  implementation: { className: "HybridReview" },
})
@iOS({
  language: "swift",
  implementation: { className: "HybridReview" },
})
export declare class Review extends HybridObject {
  public constructor();
  /** Resolves once the request has been handed to the system. */
  request(): Promise<void>;
}

import { Android, iOS, type HybridObject } from "nitro-core";

export * from "#nitro/RouterLocale";

/**
 * Reads and writes the OS per-app language, the app's locale source of truth: the per-app
 * language on iOS, `LocaleManager` on Android 13+, and app storage on older Android.
 */
@Android({ language: "kotlin", implementation: { className: "HybridRouterLocale" } })
@iOS({ language: "swift", implementation: { className: "HybridRouterLocale" } })
export declare class RouterLocale extends HybridObject {
  public constructor();
  /** The per-app language first when one is set, then the system's preferred languages, as BCP 47 tags. */
  languages(): string[];
  /** Sets the per-app language to a BCP 47 tag. */
  setLanguage(tag: string): void;
}

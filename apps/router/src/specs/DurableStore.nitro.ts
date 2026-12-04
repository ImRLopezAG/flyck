import { Android, iOS, type HybridObject } from "nitro-core";

export * from "#nitro/DurableStore";

/**
 * A small string store that survives the app being killed: `UserDefaults` on iOS and
 * `SharedPreferences` on Android. It holds the offline mutation queue, so keep values small.
 */
@Android({
  language: "kotlin",
  implementation: { className: "HybridDurableStore" },
})
@iOS({
  language: "swift",
  implementation: { className: "HybridDurableStore" },
})
export declare class DurableStore extends HybridObject {
  public constructor();
  getItem(key: string): string | undefined;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

import { loadHybrid } from "../native/hybrid";
import type { RouterActivity } from "../specs/RouterActivity.nitro";

let module: RouterActivity | null | undefined;

/** nitro-router's native activity module, or undefined when the app's native project lacks it. */
export function nativeActivity(): RouterActivity | undefined {
  if (module === undefined) {
    module =
      loadHybrid<RouterActivity>("RouterActivity", (error) => {
        if (process.env.NODE_ENV !== "production") {
          console.warn(
            "nitro-router: the native module is missing, so shortcuts and Handoff are off. Run nitro-ui prepare.",
            error,
          );
        }
      }) ?? null;
  }
  return module ?? undefined;
}

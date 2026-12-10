import { loadHybrid } from "./hybrid";
import type { Updates } from "./specs/Updates.nitro";

let module: Updates | null | undefined;

/** The native updates module, or undefined when the app's native project lacks it. */
export function nativeUpdates(): Updates | undefined {
  if (module === undefined) {
    module =
      loadHybrid<Updates>("Updates", (error) => {
        if (process.env.NODE_ENV !== "production") {
          console.warn(
            "@flyck/updates: the native module is missing, so updates are off. Run nitro-ui prepare.",
            error,
          );
        }
      }) ?? null;
  }
  return module ?? undefined;
}

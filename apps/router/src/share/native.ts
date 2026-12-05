// links — begin
import { loadHybrid } from "../native/hybrid";
import type { Share } from "../specs/Share.nitro";

let module: Share | null | undefined;

/** nitro-router's native share module, or undefined when the app's native project lacks it. */
export function nativeShare(): Share | undefined {
  if (module === undefined) {
    module =
      loadHybrid<Share>("Share", (error) => {
        if (process.env.NODE_ENV !== "production") {
          console.warn("nitro-router: the native module is missing, so sharing is off. Run nitro-ui prepare.", error);
        }
      }) ?? null;
  }
  return module ?? undefined;
}
// links — end

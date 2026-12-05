import { loadHybrid } from "../native/hybrid";
import type { Permissions } from "../specs/Permissions.nitro";

let module: Permissions | null | undefined;

/** nitro-router's native permissions module, or undefined when the app's native project lacks it. */
export function nativePermissions(): Permissions | undefined {
  if (module === undefined) {
    module =
      loadHybrid<Permissions>("Permissions", (error) => {
        if (process.env.NODE_ENV !== "production") {
          console.warn(
            "nitro-router: the native module is missing, so permissions are off. Run nitro-ui prepare.",
            error,
          );
        }
      }) ?? null;
  }
  return module ?? undefined;
}

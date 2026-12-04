import { loadHybrid } from "../native/hybrid";
import type { Notifications } from "../specs/Notifications.nitro";

let module: Notifications | null | undefined;

/** nitro-router's native notifications module, or undefined when the app's native project lacks it. */
export function nativeNotifications(): Notifications | undefined {
  if (module === undefined) {
    module =
      loadHybrid<Notifications>("Notifications", (error) => {
        if (process.env.NODE_ENV !== "production") {
          console.warn(
            "nitro-router: the native module is missing, so notifications are off. Run nitro-ui prepare.",
            error,
          );
        }
      }) ?? null;
  }
  return module ?? undefined;
}

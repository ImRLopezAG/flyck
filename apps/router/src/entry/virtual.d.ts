declare module "virtual:nitro-router/router-entry" {
  import type { AnyNitroRouter } from "../router/createRouter";

  export function getRouter(): AnyNitroRouter;
}

declare module "virtual:nitro-router/slots" {
  import type { SlotDefinition } from "../slots/slotRouter";

  export const slots: readonly SlotDefinition[];
}

declare module "virtual:nitro-router/splash" {
  /** The plugin's `splash` option, or `undefined` when the app has none. */
  export const splash: import("../splash/config").MaybeSplashConfig;
}

declare module "virtual:nitro-router/linking" {
  /** The URL prefixes of the plugin's `linking` schemes and domains. */
  export const prefixes: readonly string[];
}

declare module "virtual:nitro-router/query" {
  /** TanStack Query's `focusManager` when the app can resolve `@tanstack/query-core`. */
  export const focusManager: import("../state/focusManager").QueryFocusManager | undefined;
}

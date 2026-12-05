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
  /** The plugin's `auth.callback` URLs, which never route. */
  export const authCallbacks: readonly string[];
}

declare module "virtual:nitro-router/query" {
  /** TanStack Query's `focusManager` when the app can resolve `@tanstack/query-core`. */
  export const focusManager: import("../state/focusManager").QueryFocusManager | undefined;
  // offline — begin
  /** TanStack Query's `onlineManager` when the app can resolve `@tanstack/query-core`. */
  export const onlineManager: import("../state/network").QueryOnlineManager | undefined;
  // offline — end
}

declare module "virtual:nitro-router/theme" {
  /** The default export of the app's `src/theme.ts`, or `undefined` when it has none. */
  export const theme: import("../theme/defineTheme").ThemeDefinition<unknown> | undefined;
  /** The platform the build is for; undefined in tooling builds. */
  export const platform: "ios" | "android" | undefined;
}

// flags — begin
declare module "virtual:nitro-router/flags" {
  /** The default export of the app's `src/flags.ts`, or `undefined` when it has none. */
  export const flags: import("../flags/types").FlagDeclaration | undefined;
}
// flags — end
// i18n — begin
declare module "virtual:nitro-router/i18n-entry" {
  /** The i18n config when app.json lists nitro-router/plugin/i18n, or `undefined`. */
  export const i18n: import("../i18n/config").I18nRuntimeConfig | undefined;
}
// i18n — end

// tasks — begin
declare module "virtual:nitro-router/tasks" {
  /** Each file in `src/tasks/`, by task id: the file's exports. */
  export const tasks: Readonly<Record<string, { Task?: unknown }>>;
}
// tasks — end

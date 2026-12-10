import { MMKV } from "nitro-mmkv";
import "./augment";
import { currentAuth } from "flyck/kit";
import { configureFlagRuntime } from "./registry";
import type { FlagDeclaration } from "./types";

// `__root` imports its adapter from here, so this runs before the root route reads the cache.
configureFlagRuntime({
  storage: () => new MMKV({ id: "flyck.flags" }),
  userId: () => currentAuth()?.userId,
});

export { custom, growthbook, posthog } from "./adapters";
export type { GrowthBookOptions, PostHogOptions } from "./adapters";
export { useExperiment, useFlag } from "./hooks";
export { refreshFlags } from "./registry";
export type {
  BooleanFlagName,
  ExperimentName,
  FlagDeclaration,
  FlagFetchContext,
  FlagName,
  FlagSnapshot,
  FlagValue,
  FlagsAdapter,
  FlagsOptions,
  VariantOf,
} from "./types";
export type { RouteFlag, RouteVariant } from "./route";

/**
 * Declares the app's flags in `src/flags.ts` and exports the result as the default export;
 * flyck/plugin registers it, so flag names are typed with no `declare module`. `true` or
 * `false` declares an on/off flag with that default, and a list of variants declares an
 * experiment.
 *
 * @example
 * export default defineFlags({
 *   "new-editor": false,
 *   "checkout-button": ["control", "green"],
 * });
 */
export function defineFlags<const T extends FlagDeclaration>(flags: T): T {
  return flags;
}

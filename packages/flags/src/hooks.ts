import { useCallback, useEffect, useSyncExternalStore } from "react";
import { currentFlags } from "./registry";
import type { BooleanFlagName, ExperimentName, VariantOf } from "./types";
import type { FlagStore } from "./store";

function useStore(): FlagStore {
  const store = currentFlags();
  if (store === undefined) throw new Error("flyck: flags need `flags: { adapter }` on __root.");
  return store;
}

function useFlagValue<T>(store: FlagStore, read: () => T): T {
  const subscribe = useCallback((listener: () => void) => store.subscribe(() => listener()), [store]);
  return useSyncExternalStore(subscribe, read, read);
}

/** Whether an on/off flag is on. Re-renders when a fetch changes it. */
export function useFlag<TName extends BooleanFlagName>(name: TName): boolean {
  const store = useStore();
  return useFlagValue(store, () => store.get(name) === true);
}

/**
 * The variant the user was assigned in an experiment, or undefined while none is assigned. The
 * variant stays the same for the session, and the first render that shows one sends its
 * exposure event through telemetry, once.
 */
export function useExperiment<TName extends ExperimentName>(name: TName): VariantOf<TName> | undefined {
  const variant = useAssignedVariant(name);
  useExposure(name, variant);
  return variant as VariantOf<TName> | undefined;
}

/** The assigned variant, without reporting an exposure. */
export function useAssignedVariant(name: string): string | undefined {
  const store = useStore();
  return useFlagValue(store, () => store.variant(name));
}

/** Reports `variant`'s exposure once it is defined. */
export function useExposure(name: string, variant: string | undefined): void {
  const store = useStore();
  useEffect(() => {
    if (variant !== undefined) store.expose(name, variant);
  }, [store, name, variant]);
}

import { useCallback, useRef, useSyncExternalStore } from "react";

/** A readable store the router creates with `@tanstack/store` atoms. */
export interface SubscribableStore<T> {
  get(): T;
  subscribe(next: (value: T) => void): { unsubscribe(): void };
}

/**
 * Reads a slice of a store and re-renders only when that slice changes. Components must use
 * the returned value rather than reading the store again, since React Compiler caches reads
 * that do not come from `useSyncExternalStore`.
 */
export function useSelector<T, S>(
  store: SubscribableStore<T>,
  select: (value: T) => S,
  equal: (a: S, b: S) => boolean = Object.is,
): S {
  const last = useRef<{ value: S } | undefined>(undefined);
  const getSnapshot = () => {
    const next = select(store.get());
    if (last.current !== undefined && equal(last.current.value, next)) return last.current.value;
    last.current = { value: next };
    return next;
  };
  const subscribe = useCallback(
    (listener: () => void) => {
      const subscription = store.subscribe(listener);
      return () => subscription.unsubscribe();
    },
    [store],
  );
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

/** Shallow equality for plain objects and arrays, enough for params, search and selected slices. */
export function shallowEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  return keys.every((key) => Object.is((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]));
}

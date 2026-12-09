/**
 * Flyck's built-in store: `@tanstack/store`, the same reactive core the router runs on, plus a
 * `useStore` hook with selectors. A "signal module" is a plain module that exports stores, the
 * values derived from them and the functions that change them; screens read slices with
 * `useStore(store, select)` and re-render only when their slice changes.
 *
 * ```ts
 * // src/app/cart.ts
 * import { createStore, derived, batch } from "flyck/store";
 * export const cart = createStore({ items: [] as Item[] });
 * export const count = derived(() => cart.state.items.length);
 * export const add = (item: Item) => cart.setState((s) => ({ items: [...s.items, item] }));
 * ```
 */
import { createAtom, createStore, type Readable, type ReadonlyStore } from "@tanstack/store";
import { useSelector } from "../router/useSelector";

export { batch, createAsyncAtom, createAtom, createStore, flush, shallow, ReadonlyStore, Store } from "@tanstack/store";
export type {
  Atom,
  Observer,
  Readable,
  ReadonlyAtom,
  StoreActionMap,
  StoreActionsFactory,
  Subscription,
} from "@tanstack/store";

/**
 * A read-only store computed from other stores and atoms. It tracks what `compute` reads, and
 * recomputes lazily when one of them changes. Same as `createStore(compute)`.
 */
export function derived<T>(compute: (previous?: T) => T): ReadonlyStore<T> {
  return createStore(compute);
}

/**
 * Runs `run` now and each time a store it read changes; returns a function that stops it. For
 * side effects outside React, such as persisting a store. Changes inside `batch` run it once.
 */
export function effect(run: () => void): () => void {
  const tracker = createAtom(() => {
    run();
    return {};
  });
  const subscription = tracker.subscribe(() => {});
  return () => subscription.unsubscribe();
}

/** Anything `useStore` reads: a `Store`, `ReadonlyStore`, atom or derived store. */
export type StoreLike<T> = Pick<Readable<T>, "get" | "subscribe">;

/**
 * Reads `store`, or the slice `select` picks, and re-renders only when that slice changes by
 * `equal` (`Object.is` by default; pass `shallow` for a selected object or array).
 */
export function useStore<T>(store: StoreLike<T>): T;
export function useStore<T, S>(store: StoreLike<T>, select: (state: T) => S, equal?: (a: S, b: S) => boolean): S;
export function useStore<T, S>(
  store: StoreLike<T>,
  select: (state: T) => S = (state) => state as unknown as S,
  equal: (a: S, b: S) => boolean = Object.is,
): S {
  return useSelector(store, select, equal);
}

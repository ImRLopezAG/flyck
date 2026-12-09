/**
 * Flyck's built-in store: TanStack Store (https://tanstack.com/store), re-exported as is. The core
 * comes from `@tanstack/store` (the reactive core the router already runs on) and the React hooks
 * from `@tanstack/react-store`, so TanStack's own docs apply word for word.
 *
 * ```ts
 * // src/app/cart.ts
 * import { createStore, useSelector } from "flyck/store";
 * export const cart = createStore({ items: [] as Item[] });
 * // A derived store: createStore with a function recomputes when the stores it reads change.
 * export const count = createStore(() => cart.state.items.length);
 * export const add = (item: Item) => cart.setState((s) => ({ items: [...s.items, item] }));
 * // In a component: re-renders only when the selected slice changes.
 * const n = useSelector(count);
 * ```
 *
 * `@tanstack/react-store` lists `react-dom` as a peer, but none of the modules this entry loads
 * import it: they need only `react`, `react/jsx-runtime`, `@tanstack/store` and the
 * `use-sync-external-store` shim.
 */
export { batch, createAtom, createStore, shallow } from "@tanstack/store";
export type {
  Atom,
  AtomOptions,
  Observer,
  Readable,
  ReadonlyAtom,
  ReadonlyStore,
  Store,
  StoreActionMap,
  StoreActionsFactory,
  Subscription,
} from "@tanstack/store";
export { createStoreContext, useSelector, useStore } from "@tanstack/react-store";
export type { UseSelectorOptions } from "@tanstack/react-store";

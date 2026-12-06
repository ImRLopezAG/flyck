import { useSyncExternalStore } from "react";
import type { ShownTodo, Todo } from "./logic";

export interface ListSnapshot {
  items: ShownTodo[];
  ready: boolean;
}

/** What a list screen needs from a list, whichever way the list reaches the server. */
export interface ListSource {
  /** The screen's title. */
  title: string;
  /** What the list holds, singular and plural, lower case: "todo" and "todos". */
  noun: { one: string; many: string };
  /**
   * The list's rows, confirmed ones and ones whose change is still on its way, and whether the
   * list has loaded or failed to. The screen shows nothing at all before that.
   */
  useList: () => ListSnapshot;
  add: (todo: Todo) => void;
  toggle: (id: string, done: boolean) => void;
  remove: (id: string) => void;
}

/**
 * A snapshot that changes only when something it reads changed, for `useSyncExternalStore`.
 * `watch` calls `notify` on any change and returns a function that stops watching.
 */
export function createListStore<T>(options: { read: () => T; watch: (notify: () => void) => () => void }) {
  const listeners = new Set<() => void>();
  let snapshot: T | undefined;
  let stop: (() => void) | undefined;

  const notify = () => {
    snapshot = undefined;
    for (const listener of listeners) listener();
  };
  const get = (): T => (snapshot ??= options.read());
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    stop ??= options.watch(notify);
    return () => {
      listeners.delete(listener);
      if (listeners.size === 0) {
        stop?.();
        stop = undefined;
        snapshot = undefined;
      }
    };
  };
  return { use: () => useSyncExternalStore(subscribe, get, get) };
}

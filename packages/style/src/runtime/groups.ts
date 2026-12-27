import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useSyncExternalStore } from "react";

type GroupFlags = { active: boolean; focus: boolean };
type Snapshot = Readonly<Record<string, GroupFlags>>;

/** The press and focus state of the `group` elements around a view, observed only by views that read it. */
export class GroupStore {
  private own: Record<string, GroupFlags> = {};
  private snapshot: Snapshot = {};
  private readonly listeners = new Set<() => void>();
  private unsubscribeParent: (() => void) | undefined;

  constructor(private readonly parent: GroupStore | undefined) {}

  get = (): Snapshot => this.snapshot;

  subscribe = (onChange: () => void) => {
    if (this.listeners.size === 0 && this.parent !== undefined) {
      this.unsubscribeParent = this.parent.subscribe(() => this.refresh());
      this.refresh();
    }
    this.listeners.add(onChange);
    return () => {
      this.listeners.delete(onChange);
      if (this.listeners.size === 0) this.unsubscribeParent?.();
    };
  };

  set(names: readonly string[], flags: GroupFlags) {
    this.own = Object.fromEntries(names.map((name) => [name, flags]));
    this.refresh();
  }

  private refresh() {
    const next = { ...this.parent?.get(), ...this.own };
    if (JSON.stringify(next) === JSON.stringify(this.snapshot)) return;
    this.snapshot = next;
    for (const listener of this.listeners) listener();
  }
}

export const GroupContext = createContext<GroupStore | undefined>(undefined);

const EMPTY: Snapshot = {};
const ignore = () => () => {};

/** The enclosing groups' state, subscribed only when `enabled`. */
export function useGroups(enabled: boolean): Snapshot {
  const store = useContext(GroupContext);
  const subscribe = useCallback(
    (onChange: () => void) => (enabled && store !== undefined ? store.subscribe(onChange) : ignore()),
    [store, enabled],
  );
  return useSyncExternalStore(subscribe, enabled && store !== undefined ? store.get : () => EMPTY);
}

/** A store for a `group` element's descendants, kept in step with its press and focus state. */
export function useGroupStore(names: readonly string[], active: boolean, focus: boolean): GroupStore | undefined {
  const parent = useContext(GroupContext);
  const store = useMemo(() => (names.length > 0 ? new GroupStore(parent) : undefined), [parent, names.length > 0]);
  useLayoutEffect(() => store?.set(names, { active, focus }), [store, names, active, focus]);
  return store;
}

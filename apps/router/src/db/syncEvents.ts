import type { NavigationSpan } from "../telemetry/events";
import { withDatabaseLock } from "./connection";

const pulls = new WeakMap<object, Set<() => Promise<void>>>();
/** One innermost lock and refresh wrapper, independent of collection/policy creation order. */
export function observeDatabasePull(db: { pull(): Promise<boolean> }, listener?: () => Promise<void>) {
  let listeners = pulls.get(db);
  if (!listeners) {
    pulls.set(db, (listeners = new Set()));
    const pull = db.pull.bind(db);
    db.pull = async () => {
      const result = await withDatabaseLock(db, pull);
      await Promise.all([...(pulls.get(db) ?? [])].map((refresh) => refresh()));
      return result;
    };
  }
  if (listener) listeners.add(listener);
  return () => {
    if (listener) listeners.delete(listener);
  };
}

const changes = new WeakMap<object, Set<() => void>>();
export function databaseChanged(db: object) {
  for (const listener of changes.get(db) ?? []) listener();
}
export function observeDatabaseChanges(db: object, listener: () => void) {
  let listeners = changes.get(db);
  if (!listeners) changes.set(db, (listeners = new Set()));
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

const spans = new Set<(span: NavigationSpan) => void>();
export function observeSyncSpans(listener: (span: NavigationSpan) => void) {
  spans.add(listener);
  return () => void spans.delete(listener);
}
export function emitSyncSpan(span: NavigationSpan) {
  for (const listener of spans) {
    try {
      listener(span);
    } catch (error) {
      console.error("nitro-router: sync telemetry failed", error);
    }
  }
}

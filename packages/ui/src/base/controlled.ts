import { useCallback, useRef } from "react";

/**
 * Keeps a native control showing its controlled prop when the app rejects a change.
 *
 * The native view applies a change before JS hears of it. When the app's handler leaves the
 * prop as it was, React has nothing to update, so the native view would keep the rejected value.
 * `report` calls the app's handler and, once React has had a chance to commit, writes the prop
 * back to the view if the app did not adopt the reported value.
 *
 * Attach `ref` to the native view and wire its change event through `report`; both are stable.
 */
export function useControlled<View extends object, Value>(
  value: Value,
  write: (view: View, value: Value) => void,
  onChange: ((next: Value) => void) | undefined,
) {
  const view = useRef<View | null>(null);
  const latest = useRef({ value, write, onChange });
  latest.current = { value, write, onChange };
  const ref = useCallback((next: View | null) => {
    view.current = next;
  }, []);
  const report = useCallback((next: Value) => {
    latest.current.onChange?.(next);
    setTimeout(() => {
      const { value: current, write: apply } = latest.current;
      if (view.current !== null && !Object.is(current, next)) apply(view.current, current);
    }, 0);
  }, []);
  return { ref, view, report };
}

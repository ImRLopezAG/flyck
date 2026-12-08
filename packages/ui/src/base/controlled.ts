import { useCallback, useMemo, useRef, type Ref } from "react";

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

/**
 * A function that stays the same across renders and calls the latest `handler`. The renderer
 * compares props by identity, so a new closure every render would reset the native callback.
 */
export function useStableCallback<Args extends unknown[], Result>(
  handler: ((...args: Args) => Result) | undefined,
): (...args: Args) => Result | undefined {
  const latest = useRef(handler);
  latest.current = handler;
  return useCallback((...args: Args) => latest.current?.(...args), []);
}

/**
 * `value` itself while its JSON is unchanged, else the new value. The renderer compares array
 * props item by item by identity, so rebuilt objects would reset the native prop every render.
 */
export function useStructural<Value>(value: Value): Value {
  const previous = useRef<{ key: string; value: Value } | undefined>(undefined);
  const key = JSON.stringify(value);
  if (previous.current?.key !== key) previous.current = { key, value };
  return previous.current.value;
}

/** One stable ref that hands the view to each of `refs`, such as the app's and the component's own. */
export function useMergedRef<T>(...refs: (Ref<T> | undefined)[]): (value: T | null) => void {
  // oxlint-disable-next-line react-hooks/exhaustive-deps -- the refs themselves are the dependencies
  return useMemo(
    () => (value: T | null) => {
      for (const ref of refs) {
        if (typeof ref === "function") ref(value);
        else if (ref != null) (ref as { current: T | null }).current = value;
      }
    },
    refs,
  );
}

// A plain stand-in for Nitro UI's renderer: registerView returns a component that renders an
// element carrying its props, creates a fake native view through its ref, and applies the prop
// setters to it on every render, as the real renderer does.
import { createElement, forwardRef, useImperativeHandle, useLayoutEffect, useRef } from "react";

export const viewPropsSetters = {};

export const fakeViews: Record<string, unknown>[] = [];

type Setter = (view: Record<string, unknown>, value: unknown) => void;

export function registerView(type: string, factory: () => unknown, setters: Record<string, Setter> = {}) {
  return forwardRef<unknown, Record<string, unknown>>((props, ref) => {
    const view = useRef<Record<string, unknown> | undefined>(undefined);
    if (view.current === undefined) {
      view.current = factory() as Record<string, unknown>;
      fakeViews.push(view.current);
    }
    useLayoutEffect(() => {
      for (const [name, set] of Object.entries(setters)) if (name in props) set(view.current!, props[name]);
    });
    useImperativeHandle(ref, () => view.current, []);
    return createElement(type, props);
  });
}

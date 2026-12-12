// A plain stand-in for Nitro UI's renderer: registerView returns a component that renders an
// element carrying its props, and exposes a fake native view through its ref.
import { createElement, forwardRef, useImperativeHandle } from "react";

export const viewPropsSetters = {};

export const fakeViews: Record<string, unknown>[] = [];

export function registerView(type: string, factory: () => unknown) {
  return forwardRef<unknown, Record<string, unknown>>((props, ref) => {
    useImperativeHandle(ref, () => {
      const view = factory() as Record<string, unknown>;
      fakeViews.push(view);
      return view;
    }, []);
    return createElement(type, props);
  });
}

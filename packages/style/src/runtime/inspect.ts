import type { NativeStyle } from "../core/types";

/** A mounted styled view as development tools see it. */
export interface InspectedView {
  /** Stable while the view stays mounted. */
  id: string;
  /** The styled component's display name. */
  component: string;
  /** Its classes, StyleX's included, when known. */
  className: string;
  /** The `layout`, `style` and Text props its classes resolve to now, explicit props applied. */
  native: NativeStyle;
  /** Its native view now, or null once detached; lets devtools match a tapped view to this one. */
  view?: () => unknown;
}

export interface StyleInspector {
  report(view: InspectedView): void;
  remove(id: string): void;
}

let inspector: StyleInspector | undefined;
let nextId = 0;

/**
 * Reports every styled view's resolved props to `target` while it is set, for development tools. In
 * development builds the style plugins route every `className` through the runtime, so constant styles
 * are reported too. Returns a function that stops reporting.
 */
export function inspectStyledViews(target: StyleInspector): () => void {
  inspector = target;
  return () => {
    if (inspector === target) inspector = undefined;
  };
}

export const currentInspector = () => inspector;
export const newInspectedId = () => `styled-${++nextId}`;

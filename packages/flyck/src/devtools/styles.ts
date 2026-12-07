import { themeStyles, type InspectedStyledView as InspectedView, type StyledViewInspector } from "../theme/styleHooks";

/** `@flyck/style`'s inspector; without it no view is listed. */
const inspectStyledViews = (inspector: StyledViewInspector): (() => void) =>
  themeStyles()?.inspectStyledViews?.(inspector) ?? (() => {});

/** A styled view as the Styles panel shows it, colours written as `#rrggbbaa`. */
export interface StyledViewSnapshot {
  id: string;
  component: string;
  className: string;
  layout?: Record<string, unknown>;
  style?: Record<string, unknown>;
  text?: Record<string, unknown>;
}

// Bounds what one snapshot carries when a long list mounts many styled rows.
const MAX_VIEWS = 300;

const views = new Map<string, StyledViewSnapshot>();
const listeners = new Set<() => void>();
let stopInspecting: (() => void) | undefined;

const hex = (value: number) => `#${(value >>> 0).toString(16).padStart(8, "0")}`;

/** Colour props hold 0xRRGGBBAA numbers; the panel reads them as hex. */
function readable(value: unknown, colour = false): unknown {
  if (typeof value === "number") return colour ? hex(value) : value;
  if (Array.isArray(value)) return value.map((item) => readable(item, colour));
  if (typeof value === "object" && value !== null) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, readable(item, /colou?r|background/i.test(key))]),
    );
  }
  return value;
}

function snapshotOf(view: InspectedView): StyledViewSnapshot {
  const { layout, style, text } = view.native;
  return {
    id: view.id,
    component: view.component,
    className: view.className,
    ...(layout !== undefined && { layout: readable(layout) as Record<string, unknown> }),
    ...(style !== undefined && { style: readable(style) as Record<string, unknown> }),
    ...(text !== undefined && { text: readable(text) as Record<string, unknown> }),
  };
}

const notify = () => {
  for (const listener of listeners) listener();
};

/**
 * Follows the resolved `layout`, `style` and Text props of every mounted styled view, calling
 * `onChange` when one mounts, changes or unmounts. Windows share one inspector.
 */
export function watchStyles(onChange: () => void): () => void {
  listeners.add(onChange);
  stopInspecting ??= inspectStyledViews({
    report(view) {
      const next = snapshotOf(view);
      const previous = views.get(view.id);
      if (previous !== undefined && JSON.stringify(previous) === JSON.stringify(next)) return;
      if (previous === undefined && views.size >= MAX_VIEWS) return;
      views.set(view.id, next);
      notify();
    },
    remove(id) {
      if (views.delete(id)) notify();
    },
  });
  return () => {
    listeners.delete(onChange);
    if (listeners.size > 0) return;
    stopInspecting?.();
    stopInspecting = undefined;
    views.clear();
  };
}

/** The styled views mounted now, in mount order. */
export const styledViews = (): StyledViewSnapshot[] => [...views.values()];

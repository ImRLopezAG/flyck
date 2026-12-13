import { themeStyles, type InspectedStyledView as InspectedView, type StyledViewInspector } from "flyck/kit";

/** `@flyck/style`'s inspector; without it no view is listed. */
const inspectStyledViews = (inspector: StyledViewInspector): (() => void) =>
  themeStyles()?.inspectStyledViews?.(inspector) ?? (() => {});

/** A styled view as the Styles panel shows it, colours written as `#RRGGBB` or `#RRGGBBAA`. */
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
// Readers of each listed view's native view, for tap inspection; never sent to the panel.
const readers = new Map<string, () => unknown>();
const listeners = new Set<() => void>();
let stopInspecting: (() => void) | undefined;

/** A 0xRRGGBBAA colour as `#RRGGBB` when opaque, else `#RRGGBBAA`. */
export function colourHex(value: number): string {
  const rgba = value >>> 0;
  const rgb = (rgba >>> 8).toString(16).padStart(6, "0");
  const alpha = rgba & 0xff;
  return `#${rgb}${alpha === 0xff ? "" : alpha.toString(16).padStart(2, "0")}`.toUpperCase();
}

const COLOUR_KEY = /colou?r|background|tint/i;

/**
 * Colour props hold 0xRRGGBBAA numbers; the panel reads them as hex. A themed colour nests them
 * under its scheme (`borderColor: { light, dark }`), so a colour key marks everything below it.
 */
function readable(value: unknown, colour = false): unknown {
  if (typeof value === "number") return colour ? colourHex(value) : value;
  if (Array.isArray(value)) return value.map((item) => readable(item, colour));
  if (typeof value === "object" && value !== null) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, readable(item, colour || COLOUR_KEY.test(key))]),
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
      if (view.view !== undefined && (previous !== undefined || views.size < MAX_VIEWS))
        readers.set(view.id, view.view);
      if (previous !== undefined && JSON.stringify(previous) === JSON.stringify(next)) return;
      if (previous === undefined && views.size >= MAX_VIEWS) return;
      views.set(view.id, next);
      notify();
    },
    remove(id) {
      readers.delete(id);
      if (views.delete(id)) notify();
    },
  });
  return () => {
    listeners.delete(onChange);
    if (listeners.size > 0) return;
    stopInspecting?.();
    stopInspecting = undefined;
    views.clear();
    readers.clear();
  };
}

/** The styled views mounted now, in mount order. */
export const styledViews = (): StyledViewSnapshot[] => [...views.values()];

/** The listed styled view `id` now, or undefined once it unmounted. */
export const styledView = (id: string): StyledViewSnapshot | undefined => views.get(id);

/**
 * The listed styled views with readers for their native views, for tap inspection. A reader
 * returns null once its view detached.
 */
export const styledViewHandles = (): { id: string; view: () => unknown }[] =>
  [...readers].map(([id, view]) => ({ id, view }));

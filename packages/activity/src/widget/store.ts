import { createElement, useMemo, useSyncExternalStore } from "react";
import type { AnyRouter } from "@tanstack/router-core";
import type { Register } from "flyck";
import { getTheme, type RouteTarget } from "flyck/kit";
import type { AnyWidget, Widget } from "./createWidget";
import {
  LAYOUT_VERSION,
  THEME_COLOR_KEYS,
  layoutPalette,
  widgetKind,
  widgetStorageKey,
  type LayoutNode,
  type PaletteColor,
  type WidgetPayload,
} from "./layout";
import { renderLayout } from "./render";

/** The app's widgets by id, as the generated `widgets.gen.ts` registers them. */
export type RegisteredWidgets = Register extends { widgets: infer TWidgets } ? TWidgets : Record<string, AnyWidget>;

/** A widget id: a key of the registry, or any string before the app has widgets. */
export type WidgetId = Extract<keyof RegisteredWidgets, string>;

type WidgetOf<TId extends WidgetId> = RegisteredWidgets[TId] extends AnyWidget ? RegisteredWidgets[TId] : AnyWidget;
/** What `setData` takes for a widget. */
export type WidgetInput<TId extends WidgetId> =
  WidgetOf<TId> extends Widget<string, infer TInput, any, any> ? TInput : never;
/** The data a widget draws, as `useWidget` returns it. */
export type WidgetData<TId extends WidgetId> =
  WidgetOf<TId> extends Widget<string, any, infer TData, any> ? TData : never;

/** A widget's handle, from `useWidget` or `getWidget`. */
export interface WidgetHandle<TInput, TData> {
  /** The last data written, kept across launches; undefined until the first `setData`. */
  readonly data: TData | undefined;
  /**
   * Validates the data, renders the widget's component to its layout for each family, stores it and
   * asks the system to redraw. Calls in one tick render and reload once; an unchanged layout is not
   * reloaded, and a widget nobody has installed is only stored.
   */
  setData(this: void, data: TInput | ((previous: TData | undefined) => TInput)): void;
  /** Asks the system to redraw the widget from what is stored. */
  reload(this: void): void;
  /** Whether the widget is on a home screen now. */
  isInstalled(this: void): Promise<boolean>;
}

/** The native calls the store makes, swappable in tests. */
export interface WidgetHost {
  read(key: string): string | undefined;
  write(key: string, json: string): void;
  reload(kind: string): void;
  installedKinds(): Promise<string[]>;
  url(target: RouteTarget<AnyRouter, string | undefined>): string;
  /** The theme colours in both schemes, or undefined without a theme. */
  palette(): Record<string, PaletteColor> | undefined;
}

interface Entry {
  widget: AnyWidget;
  data: unknown;
  /** The stored payload, as JSON. */
  stored: string | undefined;
  /** The stored layout and palette, as JSON: what decides a reload. */
  drawn: string | undefined;
  pending: { update: unknown } | undefined;
  listeners: Set<() => void>;
  handle: WidgetHandle<unknown, unknown>;
}

/** The theme colours of `defineTheme` in both schemes, keyed as layouts name them (`theme.card`). */
export function themePalette(): Record<string, PaletteColor> | undefined {
  return layoutPalette(
    JSON.stringify(THEME_COLOR_KEYS.map((key) => `theme.${key}`)),
    getTheme("light"),
    getTheme("dark"),
  );
}

const usedPalette = (layout: string, palette: Record<string, PaletteColor> | undefined) => {
  if (palette === undefined) return undefined;
  const used = Object.entries(palette).filter(([name]) => layout.includes(`"${name}"`));
  return used.length === 0 ? undefined : Object.fromEntries(used);
};

/** The widgets' runtime: the registry `widgets.gen` fills and the handles `useWidget` and `getWidget` return. */
export function createWidgetStore(host: WidgetHost) {
  const entries = new Map<string, Entry>();
  const widgets = new Map<string, AnyWidget>();

  function render(widget: AnyWidget, data: unknown): { payload: WidgetPayload; drawn: string } {
    const families: Partial<Record<string, LayoutNode>> = {};
    for (const family of widget.families) {
      families[family] = renderLayout(createElement(widget.component, { data, family }), host);
    }
    const layout = JSON.stringify(families);
    const palette = usedPalette(layout, host.palette());
    const payload: WidgetPayload = { v: LAYOUT_VERSION, data, families, ...(palette ? { palette } : {}) };
    return { payload, drawn: JSON.stringify([families, palette ?? null]) };
  }

  async function flush(entry: Entry) {
    const pending = entry.pending;
    entry.pending = undefined;
    if (pending === undefined) return;
    const input =
      typeof pending.update === "function"
        ? (pending.update as (previous: unknown) => unknown)(entry.data)
        : pending.update;
    const data = entry.widget.validate(input);
    const { payload, drawn } = render(entry.widget, data);
    entry.data = data;
    // A subscriber failure must not prevent persistence or the native redraw.
    for (const listener of Array.from(entry.listeners)) {
      try {
        listener();
      } catch (error) {
        console.error("flyck: a widget subscriber threw.", error);
      }
    }
    const json = JSON.stringify(payload);
    if (json === entry.stored) return;
    host.write(widgetStorageKey(entry.widget.id), json);
    entry.stored = json;
    const redraw = drawn !== entry.drawn;
    entry.drawn = drawn;
    if (redraw && (await installed(entry.widget.id))) host.reload(widgetKind(entry.widget.id));
  }

  async function installed(id: string) {
    try {
      return (await host.installedKinds()).includes(widgetKind(id));
    } catch {
      // Without the answer, a reload costs at most one redraw.
      return true;
    }
  }

  function entryOf(id: string): Entry {
    const found = entries.get(id);
    if (found !== undefined) return found;
    const widget = widgets.get(id);
    if (widget === undefined) {
      const known = [...widgets.keys()];
      throw new Error(
        `flyck: no widget "${id}". ${known.length === 0 ? "The app has no *.widget.tsx files, or @flyck/activity/plugin is not in app.json." : `The app's widgets are ${known.join(", ")}.`}`,
      );
    }
    const stored = host.read(widgetStorageKey(id));
    let data: unknown;
    let drawn: string | undefined;
    if (stored !== undefined) {
      try {
        const payload = JSON.parse(stored) as WidgetPayload;
        data = payload.data;
        drawn = JSON.stringify([payload.families, payload.palette ?? null]);
      } catch {
        data = undefined;
      }
    }
    const entry: Entry = {
      widget,
      data,
      stored,
      drawn,
      pending: undefined,
      listeners: new Set(),
      handle: undefined as never,
    };
    entry.handle = {
      get data() {
        return entry.data;
      },
      setData(update) {
        const first = entry.pending === undefined;
        entry.pending = { update: chain(entry.pending, update) };
        if (first) {
          queueMicrotask(() => {
            flush(entry).catch((error: unknown) => console.error(error));
          });
        }
      },
      reload: () => host.reload(widgetKind(id)),
      isInstalled: () => installed(id),
    };
    entries.set(id, entry);
    return entry;
  }

  return {
    /** Registers the app's widgets; `widgets.gen` calls it as the bundle starts. */
    register(next: Readonly<Record<string, AnyWidget>>) {
      for (const [id, widget] of Object.entries(next)) {
        widgets.set(id, widget);
        const entry = entries.get(id);
        // A reload in development replaces the component.
        if (entry !== undefined) entry.widget = widget;
      }
    },
    handle: (id: string) => entryOf(id).handle,
    subscribe(id: string, listener: () => void) {
      const entry = entryOf(id);
      entry.listeners.add(listener);
      return () => entry.listeners.delete(listener);
    },
  };
}

/** Several `setData` calls in one tick: updaters apply in order to the result of the one before. */
function chain(pending: { update: unknown } | undefined, update: unknown): unknown {
  if (pending === undefined || typeof update !== "function") return update;
  const before = pending.update;
  const after = update as (previous: unknown) => unknown;
  return (previous: unknown) =>
    after(typeof before === "function" ? (before as (p: unknown) => unknown)(previous) : before);
}

export type WidgetStore = ReturnType<typeof createWidgetStore>;

let current: WidgetStore | undefined;
let makeHost: (() => WidgetHost) | undefined;

/** Sets how the app's store reaches native code; the package entry calls it once. */
export function provideWidgetHost(host: () => WidgetHost): void {
  makeHost = host;
}

/** The app's widget store. */
export function widgetStore(): WidgetStore {
  if (current === undefined) {
    if (makeHost === undefined) throw new Error("flyck: import @flyck/activity before using widgets.");
    current = createWidgetStore(makeHost());
  }
  return current;
}

/** Replaces the app's store, for tests. */
export function setWidgetStore(store: WidgetStore | undefined): void {
  current = store;
}

/** Registers the app's widgets; the generated widget registry calls it. */
export function registerWidgets(widgets: Readonly<Record<string, AnyWidget>>): void {
  widgetStore().register(widgets);
}

/**
 * A widget by id, outside React: in tasks, push handlers and stores. Typed by the generated
 * registry, so a wrong id or data shape is a type error.
 */
export function getWidget<const TId extends WidgetId>(id: TId): WidgetHandle<WidgetInput<TId>, WidgetData<TId>> {
  return widgetStore().handle(id) as WidgetHandle<WidgetInput<TId>, WidgetData<TId>>;
}

/**
 * A widget by id, from any screen: its last data, which re-renders the component when it changes,
 * and `setData`, `reload` and `isInstalled`. Never import the widget's file; its id is enough.
 */
export function useWidget<const TId extends WidgetId>(options: {
  from: TId;
}): WidgetHandle<WidgetInput<TId>, WidgetData<TId>> {
  const store = widgetStore();
  const handle = store.handle(options.from);
  const data = useSyncExternalStore(
    (listener) => store.subscribe(options.from, listener),
    () => handle.data,
    () => handle.data,
  );
  return useMemo(
    () => ({
      data,
      setData: handle.setData,
      reload: handle.reload,
      isInstalled: handle.isInstalled,
    }),
    [data, handle],
  ) as WidgetHandle<WidgetInput<TId>, WidgetData<TId>>;
}

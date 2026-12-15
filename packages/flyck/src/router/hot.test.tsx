import "../../test/register";
import { join } from "node:path";
import type { AnyRoute } from "@tanstack/router-core";
import { createElement, type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { rolldown } from "rolldown";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { RouterContext } from "./context";
import { createRouter, type AnyFlyck } from "./createRouter";
import { createFileRoute } from "./fileRoute";
import { useParams } from "./hooks";
import {
  acceptRouteUpdate,
  compareRouteSources,
  RouteReloadRequired,
  resetHotRegistry,
  sameSource,
  trackRouteModule,
} from "./hot";
import { Matches } from "./Matches";
import { createRootRoute } from "./route";

const settle = () => new Promise<void>((resolve) => setTimeout(() => resolve(), 10));
const render = (router: AnyFlyck) =>
  renderToString(createElement(RouterContext.Provider, { value: router as never }, createElement(Matches)));

const MODULE = "src/routes/notes.$id.tsx";

/** What one run of the route file `notes.$id.tsx` creates; each edit is another run. */
type NoteOptions = Record<string, unknown>;
const noteRoute = (options: NoteOptions, path = "/notes/$id") =>
  createFileRoute(path as never)(options as never) as unknown as AnyRoute;

function Note(): ReactNode {
  const { id } = useParams({ from: "/notes/$id" } as never) as { id: string };
  return `note ${id}`;
}
function EditedNote(): ReactNode {
  const { id } = useParams({ from: "/notes/$id" } as never) as { id: string };
  return `edited note ${id}`;
}

/** The app as the generated tree builds it: each file's route, then `update` with its place in the tree. */
function app(options: NoteOptions) {
  const root = createRootRoute();
  const index = createFileRoute("/" as never)({ component: () => "home" } as never) as unknown as AnyRoute;
  const note = noteRoute(options);
  trackRouteModule(MODULE, note);
  index.update({ id: "/", path: "/", getParentRoute: () => root } as never);
  note.update({ id: "/notes/$id", path: "/notes/$id", getParentRoute: () => root } as never);
  const router = createRouter({ routeTree: root.addChildren([index, note]) } as never) as AnyFlyck;
  return { router, note };
}

describe("compareRouteSources", () => {
  const source = (options: Record<string, unknown>, path = "/a") => ({ root: false, path, options });

  it("applies render changes in place and reloads data changes", () => {
    expect(compareRouteSources(source({ component: Note }), source({ component: EditedNote }))).toEqual({
      kind: "compatible",
      changed: ["component"],
      reload: false,
    });
    expect(compareRouteSources(source({ loader: () => 1 }), source({ loader: () => 2 }))).toEqual({
      kind: "compatible",
      changed: ["loader"],
      reload: true,
    });
  });

  it("accepts stable structural callbacks and equal plain options", () => {
    const validateSearch = (s: object) => s;
    const update = compareRouteSources(
      source({ validateSearch, options: { title: "Notes" } }),
      source({ validateSearch, options: { title: "Notes" } }),
    );
    expect(update).toEqual({ kind: "compatible", changed: [], reload: false });
  });

  it("needs a full reload for a structural change, a new path or an unknown value", () => {
    for (const [previous, next] of [
      [source({ navigator: "stack" }), source({ navigator: "tabs" })],
      [source({ options: { title: "A" } }), source({ options: { title: "B" } })],
      [source({ validateSearch: (s: object) => s }), source({ validateSearch: () => ({}) })],
      [source({ restore: false }), source({})],
      [source({ schema: new Map() }), source({ schema: new Map() })],
      [source({}, "/a"), source({}, "/b")],
      [{ root: true, options: {} }, source({})],
    ] as const) {
      expect(compareRouteSources(previous, next).kind).toBe("incompatible");
    }
  });

  it("never infers closure equality from function text", () => {
    const capture = (value: number) => () => value;
    expect(
      compareRouteSources(source({ validateSearch: capture(1) }), source({ validateSearch: capture(2) })).kind,
    ).toBe("incompatible");
    expect(compareRouteSources(source({ loader: capture(1) }), source({ loader: capture(2) }))).toMatchObject({
      reload: true,
    });
    expect(sameSource({ a: [1, { b: () => 2 }] }, { a: [1, { b: () => 2 }] })).toBe(false);
    expect(sameSource({ a: [1] }, { a: [1, 2] })).toBe(false);
    expect(sameSource(Number.NaN, Number.NaN)).toBe(true);
  });
});

describe("acceptRouteUpdate", () => {
  beforeEach(() => {
    (globalThis as { __DEV__?: boolean }).__DEV__ = true;
    resetHotRegistry();
  });
  afterEach(() => {
    delete (globalThis as { __DEV__?: boolean }).__DEV__;
    delete (globalThis as { __reactRefresh?: unknown }).__reactRefresh;
    resetHotRegistry();
  });

  it("swaps a new component into the live route and keeps the router on the same screen", async () => {
    const { router, note } = app({ component: Note });
    await router.navigate({ to: "/notes/$id", params: { id: "7" } } as never);
    const location = router.state.location;
    const history = router.history.length;
    expect(render(router)).toBe("note 7");

    const edited = noteRoute({ component: EditedNote });
    expect(acceptRouteUpdate(MODULE, { Route: edited })).toEqual({
      kind: "compatible",
      changed: ["component"],
      reload: false,
    });
    await settle();
    // The tree still holds the first run's route, now with the edit's options and its own place.
    expect(router.routesById["/notes/$id"]).toBe(note);
    expect(note.options.component).toBe(EditedNote);
    expect(edited.id).toBe(note.id);
    expect(edited.fullPath).toBe(note.fullPath);
    expect((note.options as { path?: string }).path).toBe("/notes/$id");
    expect(router.state.location.href).toBe(location.href);
    expect(router.state.location.state.__TSR_key).toBe(location.state.__TSR_key);
    expect(router.history.length).toBe(history);
    expect(render(router)).toBe("edited note 7");
  });

  it("applies a second edit, compared with the first one, to the same live route", async () => {
    const { router, note } = app({ component: Note });
    await router.navigate({ to: "/notes/$id", params: { id: "1" } } as never);
    acceptRouteUpdate(MODULE, { Route: noteRoute({ component: EditedNote }) });
    // The second run's handler belongs to the first edit, whose own Route the tree never held.
    expect(acceptRouteUpdate(MODULE, { Route: noteRoute({ component: Note }) }).kind).toBe("compatible");
    expect(note.options.component).toBe(Note);
    expect(() => acceptRouteUpdate(MODULE, { Route: noteRoute({ component: Note, navigator: "tabs" }) })).toThrow(
      RouteReloadRequired,
    );
  });

  it("loads the route's matches again when its loader changes, without navigating", async () => {
    const { router } = app({ component: Note, loader: () => "first" });
    await router.navigate({ to: "/notes/$id", params: { id: "3" } } as never);
    const location = router.state.location;
    const loader = vi.fn(() => "second");
    expect(acceptRouteUpdate(MODULE, { Route: noteRoute({ component: Note, loader }) })).toMatchObject({
      reload: true,
    });
    await settle();
    expect(loader).toHaveBeenCalledTimes(1);
    expect(router.state.location.href).toBe(location.href);
    expect(router.state.location.state.__TSR_key).toBe(location.state.__TSR_key);
    expect(router.state.matches.at(-1)?.loaderData).toBe("second");
  });

  it("leaves a React Refresh component to React Refresh and loads nothing again", async () => {
    const loader = () => "data";
    const { router } = app({ component: Note, loader });
    await router.navigate({ to: "/notes/$id", params: { id: "3" } } as never);
    (globalThis as { __reactRefresh?: unknown }).__reactRefresh = { getFamilyByType: () => "note" };
    const invalidate = vi.spyOn(router, "invalidate");
    acceptRouteUpdate(MODULE, { Route: noteRoute({ component: EditedNote, loader }) });
    expect(invalidate).not.toHaveBeenCalled();
    delete (globalThis as { __reactRefresh?: unknown }).__reactRefresh;
    acceptRouteUpdate(MODULE, { Route: noteRoute({ component: Note, loader }) });
    expect(invalidate).toHaveBeenCalledTimes(1);
  });

  it("does not invalidate a disconnected window", () => {
    const { router } = app({ component: Note });
    router.disconnect();
    const invalidate = vi.spyOn(router, "invalidate");
    acceptRouteUpdate(MODULE, { Route: noteRoute({ component: EditedNote }) });
    expect(invalidate).not.toHaveBeenCalled();
  });

  it("throws for an edit it can't apply and leaves the live route as it was", async () => {
    const { router, note } = app({ component: Note });
    await router.navigate({ to: "/notes/$id", params: { id: "9" } } as never);
    const options = note.options;
    const reloads = [
      () => acceptRouteUpdate(MODULE, { Route: noteRoute({ component: Note, navigator: "stack" }) }),
      () => acceptRouteUpdate(MODULE, { Route: noteRoute({ component: Note }, "/memos/$id") }),
      () => acceptRouteUpdate(MODULE, { Route: noteRoute({ component: Note }), helper: 1 }),
      () => acceptRouteUpdate(MODULE, {}),
      () => acceptRouteUpdate(MODULE, { Route: { options: {} } }),
      () => acceptRouteUpdate("src/routes/untracked.tsx", { Route: noteRoute({ component: Note }) }),
    ];
    for (const reload of reloads) expect(reload).toThrow(RouteReloadRequired);
    expect(note.options).toBe(options);
    expect(render(router)).toBe("note 9");
  });

  it("explains which change needs the reload", () => {
    app({ component: Note });
    expect(() => acceptRouteUpdate(MODULE, { Route: noteRoute({ component: Note, staticData: { a: 1 } }) })).toThrow(
      `flyck: ${MODULE} needs a full reload because its "staticData" option changed.`,
    );
  });
});

describe("release builds", () => {
  /** The public `flyck` entry bundled from source with `__DEV__` defined, its packages external. */
  async function bundle(dev: boolean) {
    const build = await rolldown({
      input: join(import.meta.dirname, "../index.ts"),
      transform: { define: { __DEV__: String(dev) } },
      external: (id) => !id.startsWith(".") && !id.startsWith("/") && !id.startsWith("\0"),
      platform: "neutral",
      logLevel: "silent",
    });
    const { output } = await build.generate({ format: "esm" });
    return output.map((chunk) => ("code" in chunk ? chunk.code : "")).join("\n");
  }

  it("drop the hot update runtime and keep it in development", async () => {
    const [release, development] = await Promise.all([bundle(false), bundle(true)]);
    for (const marker of ["flyck.hot", "rememberRouteSource", "registerHotRouter"])
      expect(release).not.toContain(marker);
    expect(development).toContain("flyck.hot");
  }, 60_000);
});

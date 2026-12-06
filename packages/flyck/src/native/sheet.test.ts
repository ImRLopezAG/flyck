import "../../test/register";
import type { AnyRoute } from "@tanstack/router-core";
import { describe, expect, it } from "vite-plus/test";
import { createRouter } from "../router/createRouter";
import { createRootRoute, createRoute } from "../router/route";
import { mergeScreenOptions } from "./screenOptions";
import { sheetDetents } from "./sheet";

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 10));

function sheetTree(sheet: object | undefined, validate = true) {
  const root = createRootRoute();
  const notes = createRoute({ getParentRoute: () => root, path: "/" } as never);
  const filters = createRoute({
    getParentRoute: () => root,
    path: "filters",
    presentation: "sheet",
    ...(sheet === undefined ? {} : { sheet }),
    ...(validate
      ? { validateSearch: (search: Record<string, unknown>) => ({ detent: search.detent as string | undefined }) }
      : {}),
  } as never);
  const router = createRouter({ routeTree: root.addChildren([notes, filters]), initialHref: "/" });
  return { router, routes: router.routesById as Record<string, AnyRoute> };
}

const optionsAt = async (tree: ReturnType<typeof sheetTree>, href: string) => {
  await tree.router.navigate({ href } as never);
  await settle();
  return mergeScreenOptions(tree.routes, "__root__", tree.router.state.matches, { router: tree.router as never });
};

describe("sheet detents", () => {
  it("map a route's sheet option onto the native sheet", async () => {
    const tree = sheetTree({
      detents: ["medium", "large"],
      initialDetent: "large",
      grabber: false,
      cornerRadius: 12,
      dismissible: false,
      backgroundInteraction: "medium",
    });
    const options = await optionsAt(tree, "/filters");
    expect(options).toMatchObject({
      presentation: "modal",
      sheetAllowedDetents: [0.5, 1],
      sheetInitialDetentIndex: 1,
      sheetGrabberVisible: false,
      sheetCornerRadius: 12,
      sheetDismissible: false,
      sheetLargestUndimmedDetentIndex: 0,
    });
    expect(options.sheetSelectedDetentIndex).toBeUndefined();
  });

  it("a sheet without options rests at half height, then full, with a grabber, and can be swiped away", async () => {
    const options = await optionsAt(sheetTree(undefined), "/filters");
    expect(options).toMatchObject({
      sheetAllowedDetents: [0.5, 1],
      sheetInitialDetentIndex: 0,
      sheetGrabberVisible: true,
    });
    expect(options.sheetDismissible).not.toBe(false);
    expect(options.sheetLargestUndimmedDetentIndex).toBeUndefined();
  });

  it("orders fractions from lowest to highest and rejects heights outside (0, 1]", () => {
    expect(sheetDetents(["large", 0.25, "medium"])).toEqual([0.25, 0.5, 1]);
    expect(() => sheetDetents([0])).toThrow(/above 0 and at most 1/);
    expect(() => sheetDetents([1.5])).toThrow(/above 0 and at most 1/);
    expect(() => sheetDetents([])).toThrow(/at least one/);
  });

  it("background interaction `true` keeps the screens below undimmed at every height", async () => {
    const options = await optionsAt(sheetTree({ detents: [0.3, "large"], backgroundInteraction: true }), "/filters");
    expect(options.sheetLargestUndimmedDetentIndex).toBe(1);
  });

  it("a deep link with ?detent=large opens the sheet at that detent", async () => {
    const options = await optionsAt(sheetTree({ detents: ["medium", "large"] }), "/filters?detent=large");
    expect(options.sheetSelectedDetentIndex).toBe(1);
  });

  it("ignores a detent search value the sheet does not have", async () => {
    const options = await optionsAt(sheetTree({ detents: ["medium", "large"] }), "/filters?detent=huge");
    expect(options.sheetSelectedDetentIndex).toBeUndefined();
  });

  it("dragging the sheet writes its detent back to the search param, replacing the entry", async () => {
    const tree = sheetTree({ detents: ["medium", "large"] });
    const options = await optionsAt(tree, "/filters?detent=large");
    const length = tree.router.history.length;
    (options.onSheetDetentChange as (index: number) => void)(0);
    await settle();
    expect(tree.router.state.location.search).toEqual({ detent: "medium" });
    expect(tree.router.history.length).toBe(length);
  });

  it("a sheet route without a search validator keeps its detent out of the URL", async () => {
    const tree = sheetTree({ detents: ["medium", "large"] }, false);
    const options = await optionsAt(tree, "/filters");
    (options.onSheetDetentChange as (index: number) => void)(1);
    await settle();
    expect(tree.router.state.location.search).toEqual({});
  });
});

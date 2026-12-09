import "@flyck/devtools/register";
// Harnesses render without the app entry, so they register the shipped packages themselves.
import "@flyck/style/register";
import "@flyck/auth/register";
import "@flyck/flags/register";
import "@flyck/purchases/register";
import "@flyck/ui/register";
import "@flyck/i18n/register";
import { sheetState } from "nitro-ui-navigation";
import { describe, expect, it, waitFor } from "nitro-ui-harness";
import { Text } from "nitro-ui-renderer";
import { createRootRoute, createRoute, useSheet } from "flyck";
import { renderRouter } from "@flyck/testing";

// Sheet detents read back from the open native sheet. Dragging between detents, swipe-down on a
// non-dismissible sheet and taps through to the screen below run on the simulator and emulator,
// since the harness cannot touch the screen.

let controls: ReturnType<typeof useSheet> | undefined;

function tree(sheet: object) {
  const root = createRootRoute();
  const notes = createRoute({ getParentRoute: () => root, path: "/", component: () => <Text>notes</Text> });
  const filters = createRoute({
    getParentRoute: () => root,
    path: "filters",
    presentation: "sheet",
    sheet,
    validateSearch: (search: Record<string, unknown>) => ({ detent: search.detent as string | undefined }),
    component: function Filters() {
      controls = useSheet();
      return <Text>{`filters at ${String(controls.detent)}`}</Text>;
    },
  } as never);
  return root.addChildren([notes, filters]);
}

const open = () => waitFor(() => expect(sheetState().open).toBe(true), { timeout: 5000 });

describe("sheet detents", () => {
  it("a medium-and-large sheet opens at medium", async () => {
    const rendered = await renderRouter({ routeTree: tree({ detents: ["medium", "large"] }), initialUrl: "/" });
    await rendered.router.navigate({ to: "/filters" } as never);
    await open();
    expect(sheetState().detentIndex).toBe(0);
    expect(controls?.detent).toBe("medium");
    rendered.expectInSync();
  });

  it("a deep link with ?detent=large opens the sheet at large", async () => {
    const rendered = await renderRouter({
      routeTree: tree({ detents: ["medium", "large"] }),
      initialUrl: "/",
    });
    await rendered.openUrl("/filters?detent=large");
    await open();
    await waitFor(() => expect(sheetState().detentIndex).toBe(1), { timeout: 3000 });
    expect(controls?.detent).toBe("large");
  });

  it("setDetent moves the open sheet and writes the param", async () => {
    const rendered = await renderRouter({ routeTree: tree({ detents: ["medium", "large"] }), initialUrl: "/" });
    await rendered.router.navigate({ to: "/filters" } as never);
    await open();
    controls!.setDetent("large");
    await rendered.settle();
    await waitFor(() => expect(sheetState().detentIndex).toBe(1), { timeout: 3000 });
    expect(rendered.router.state.location.search).toEqual({ detent: "large" });
  });

  it("background interaction leaves the screens below undimmed", async () => {
    const rendered = await renderRouter({
      routeTree: tree({ detents: [0.3, "large"], backgroundInteraction: true, dismissible: false }),
      initialUrl: "/",
    });
    await rendered.router.navigate({ to: "/filters" } as never);
    await open();
    expect(sheetState().backgroundInteractive).toBe(true);
    // A non-dismissible sheet still closes from the router.
    rendered.router.history.back();
    await rendered.settle();
    await waitFor(() => expect(sheetState().open).toBe(false), { timeout: 3000 });
  });
});

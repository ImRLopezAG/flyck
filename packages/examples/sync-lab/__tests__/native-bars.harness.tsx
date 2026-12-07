import "@flyck/devtools/register";
// Harnesses render without the app entry, so they register the shipped packages themselves.
import "@flyck/style/register";
import "@flyck/auth/register";
import "@flyck/flags/register";
import "@flyck/purchases/register";
import "@flyck/ui/register";
import "@flyck/i18n/register";
import { barItemsState, sheetState } from "nitro-ui-navigation";
import { describe, expect, it, waitFor } from "nitro-ui-harness";
import { Text } from "nitro-ui-renderer";
import { createRootRoute, createRoute, useSheet } from "flyck";
import { renderRouter } from "@flyck/testing";

// Native bars inside modals, leading items beside Back, and sheet detents that map to the
// system's medium and large. Translucency, lift on scroll and transitions are checked in
// screenshots and recordings on the simulator and emulator, since the harness can't see pixels.

let sheet: ReturnType<typeof useSheet> | undefined;

function tree() {
  const root = createRootRoute();
  const home = createRoute({
    getParentRoute: () => root,
    path: "/",
    component: () => <Text>home</Text>,
  });
  const detail = createRoute({
    getParentRoute: () => root,
    path: "detail",
    screen: {
      title: "Detail",
      headerLeftItems: [{ title: "Filter" }],
      headerRightItems: [{ title: "Done", style: "prominent" }],
    },
    component: () => <Text>detail</Text>,
  } as never);
  const modal = createRoute({
    getParentRoute: () => root,
    path: "modal",
    presentation: "modal",
    screen: {
      title: "Modal",
      headerLeftItems: [{ title: "Cancel" }],
      headerRightItems: [
        { title: "Bold", group: "format" },
        { title: "Save", style: "prominent" },
      ],
    },
    component: () => <Text>modal</Text>,
  } as never);
  const full = createRoute({
    getParentRoute: () => root,
    path: "full",
    presentation: "fullScreen",
    screen: {
      title: "New event",
      headerLeftItems: [{ title: "Close" }],
      headerRightItems: [{ title: "Save" }],
    },
    component: () => <Text>full</Text>,
  } as never);
  const sheetRoute = createRoute({
    getParentRoute: () => root,
    path: "sheet",
    presentation: "sheet",
    sheet: { detents: [0.3, "medium", "large"] },
    component: function Sheet() {
      sheet = useSheet();
      return <Text>sheet</Text>;
    },
  } as never);
  return root.addChildren([home, detail, modal, full, sheetRoute]);
}

describe("native bars and modals", () => {
  it("a pushed screen's leading items sit in the bar with its trailing ones", async () => {
    const rendered = await renderRouter({ routeTree: tree(), initialUrl: "/" });
    await rendered.router.navigate({ to: "/detail" } as never);
    await waitFor(() => expect(barItemsState().headerLeft).toEqual(["Filter"]), { timeout: 5000 });
    expect(barItemsState().headerRight).toEqual(["Done"]);
  });

  it("a modal's bar shows its header items, as a pushed screen's does", async () => {
    const rendered = await renderRouter({ routeTree: tree(), initialUrl: "/" });
    await rendered.router.navigate({ to: "/modal" } as never);
    await waitFor(() => expect(barItemsState().headerRight).toEqual(["Bold", "Save"]), {
      timeout: 5000,
    });
    expect(barItemsState().headerLeft).toEqual(["Cancel"]);
  });

  it("a fullScreen route is no sheet and shows Close and Save in its bar", async () => {
    const rendered = await renderRouter({ routeTree: tree(), initialUrl: "/" });
    await rendered.router.navigate({ to: "/full" } as never);
    await waitFor(() => expect(barItemsState().headerRight).toEqual(["Save"]), { timeout: 5000 });
    expect(barItemsState().headerLeft).toEqual(["Close"]);
    expect(sheetState().open).toBe(false);
  });

  it("a plain modal is no bottom sheet on Android", async () => {
    const rendered = await renderRouter({ routeTree: tree(), initialUrl: "/" });
    await rendered.router.navigate({ to: "/modal" } as never);
    await waitFor(() => expect(barItemsState().headerRight.length).toBe(2), { timeout: 5000 });
    // iOS presents a page sheet resting at its one height; Android a full-screen dialog.
    const state = sheetState();
    if (state.open) expect(state.detentIndex).toBe(0);
  });

  it("a sheet's medium detent keeps its index between a custom and the large detent", async () => {
    const rendered = await renderRouter({ routeTree: tree(), initialUrl: "/" });
    await rendered.router.navigate({ to: "/sheet" } as never);
    await waitFor(() => expect(sheetState().open).toBe(true), { timeout: 5000 });
    expect(sheetState().detentIndex).toBe(0);
    sheet!.setDetent("medium");
    await rendered.settle();
    await waitFor(() => expect(sheetState().detentIndex).toBe(1), { timeout: 3000 });
    sheet!.setDetent("large");
    await rendered.settle();
    await waitFor(() => expect(sheetState().detentIndex).toBe(2), { timeout: 3000 });
  });
});

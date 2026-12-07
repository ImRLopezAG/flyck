import "@flyck/devtools/register";
// Harnesses render without the app entry, so they register the shipped packages themselves.
import "@flyck/style/register";
import "@flyck/auth/register";
import "@flyck/flags/register";
import "@flyck/purchases/register";
import "@flyck/ui/register";
import "@flyck/i18n/register";
import { describe, expect, it, waitFor } from "nitro-ui-harness";
import { Text } from "nitro-ui-renderer";
import { createRootRoute, createRoute } from "flyck";
import { renderRouter } from "@flyck/testing";
import { Button, Menu } from "@flyck/ui";

// The routes below are not registered, so typed `to`/`params` cannot check against them here.
type LooseProps = Record<string, unknown>;
const LooseButton = Button as unknown as (props: LooseProps) => React.ReactNode;
const LooseMenu = Menu as unknown as (props: LooseProps) => React.ReactNode;

// Native controls with typed targets. The harness cannot touch the screen, so each case calls
// the callback the native button calls on touch-down, press or menu pick; real taps run on the
// simulator and emulator.

type NativeButton = {
  onPress?: () => void;
  onPressIn?: () => void;
  onMenuOpen?: () => void;
  onMenuSelect?: (index: number) => void;
  getFrame(): { width: number; height: number };
};

function app(loads: string[]) {
  const ref = { current: null as NativeButton | null };
  const root = createRootRoute();
  const home = createRoute({
    getParentRoute: () => root,
    path: "/",
    component: () => (
      <>
        <LooseButton ref={ref} title="Open note 7" to="/notes/$id" params={{ id: "7" }} />
        <LooseMenu
          ref={
            ((view: NativeButton | null) => {
              menu.current = view;
            }) as never
          }
          title="More"
          items={[{ title: "Note 3", to: "/notes/$id", params: { id: "3" } } as never]}
        />
      </>
    ),
  });
  const menu = { current: null as NativeButton | null };
  const note = createRoute({
    getParentRoute: () => root,
    path: "notes/$id",
    loader: async ({ params }: { params: { id: string } }) => {
      loads.push(params.id);
      return params.id;
    },
    component: () => <Text>note</Text>,
  } as never);
  return { routeTree: root.addChildren([home, note]), ref, menu };
}

describe("router-integrated controls", () => {
  it("press-in on a `to` Button starts the target's loader before release, and the press navigates", async () => {
    const loads: string[] = [];
    const { routeTree, ref } = app(loads);
    const rendered = await renderRouter({ routeTree, initialUrl: "/" });
    await waitFor(() => expect(ref.current!.getFrame().width).toBeGreaterThan(0), { timeout: 5000 });
    ref.current!.onPressIn!();
    await waitFor(() => expect(loads).toEqual(["7"]), { timeout: 2000 });
    expect(rendered.router.state.location.pathname).toBe("/");
    ref.current!.onPress!();
    await rendered.settle();
    expect(rendered.router.state.location.pathname).toBe("/notes/7");
    expect(loads).toEqual(["7"]);
    rendered.expectInSync();
  });

  it("picking a Menu item with `to` navigates to it", async () => {
    const loads: string[] = [];
    const { routeTree, menu } = app(loads);
    const rendered = await renderRouter({ routeTree, initialUrl: "/" });
    await waitFor(() => expect(menu.current!.getFrame().width).toBeGreaterThan(0), { timeout: 5000 });
    menu.current!.onMenuSelect!(0);
    await rendered.settle();
    expect(rendered.router.state.location.pathname).toBe("/notes/3");
    rendered.expectInSync();
  });
});

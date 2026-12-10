import "@flyck/devtools/register";
// Harnesses render without the app entry, so they register the shipped packages themselves.
import "@flyck/style/register";
import "@flyck/auth/register";
import "@flyck/flags/register";
import "@flyck/purchases/register";
import "@flyck/ui/register";
import "@flyck/i18n/register";
import { describe, expect, it, render, waitFor } from "nitro-ui-harness";
import { Text } from "nitro-ui-renderer";
import { createRootRoute, createRoute, createRouter } from "flyck";
import { Root } from "flyck/internal";

// The generated navigators: a root stack holding a tabs screen, a stack per tab, and modals
// presented on the root stack.

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
// UIKit reports any spurious change on its transition's didShow, after the animation.
const settle = () => pause(1500);

function setup(seen: string[], initialHref = "/inbox") {
  const screen = (name: string) =>
    function Screen() {
      seen.push(name);
      return <Text>{name}</Text>;
    };
  const root = createRootRoute();
  const home = createRoute({ getParentRoute: () => root, path: "/", component: screen("home") });
  const tabs = createRoute({ getParentRoute: () => root, id: "_tabs", navigator: "tabs" });
  const inbox = createRoute({ getParentRoute: () => tabs, path: "inbox", screen: { title: "Inbox" } });
  const inboxIndex = createRoute({ getParentRoute: () => inbox, path: "/", component: screen("inbox") });
  const message = createRoute({ getParentRoute: () => inbox, path: "$id", component: screen("message") });
  const compose = createRoute({
    getParentRoute: () => inbox,
    path: "compose",
    presentation: "modal",
    component: screen("compose"),
  });
  const library = createRoute({ getParentRoute: () => tabs, path: "library", screen: { title: "Library" } });
  const libraryIndex = createRoute({ getParentRoute: () => library, path: "/", component: screen("library") });
  const routeTree = root.addChildren([
    home,
    tabs.addChildren([inbox.addChildren([inboxIndex, message, compose]), library.addChildren([libraryIndex])]),
  ]);
  let router: ReturnType<typeof createRouter> | undefined;
  const getRouter = () => (router = createRouter({ routeTree, initialHref }));
  return { getRouter, router: () => router! };
}

const hrefs = (
  router: { outlets: { snapshot(): { outlets: Record<string, readonly { href: string; host?: boolean }[]> } } },
  outlet: string,
) => router.outlets.snapshot().outlets[outlet]!.map((entry) => (entry.host === true ? "<tabs>" : entry.href));

describe("navigators", () => {
  it("renders the tabs layout with the first tab's stack", async () => {
    const seen: string[] = [];
    const { getRouter, router } = setup(seen);
    await render(<Root getRouter={getRouter as never} />);
    await waitFor(() => expect(seen).toContain("inbox"));
    expect(hrefs(router(), "main")).toEqual(["<tabs>"]);
    expect(router().state.location.pathname).toBe("/inbox");
  });

  it("pushes inside a tab", async () => {
    const seen: string[] = [];
    const { getRouter, router } = setup(seen);
    await render(<Root getRouter={getRouter as never} />);
    await waitFor(() => expect(seen).toContain("inbox"));
    await router().navigate({ to: "/inbox/$id", params: { id: "1" } } as never);
    await waitFor(() => expect(seen).toContain("message"));
    await settle();
    expect(hrefs(router(), "/_tabs/inbox")).toEqual(["/inbox", "/inbox/1"]);
    expect(router().state.location.pathname).toBe("/inbox/1");
  });

  it("navigates to another tab and keeps the first tab's stack", async () => {
    const seen: string[] = [];
    const { getRouter, router } = setup(seen);
    await render(<Root getRouter={getRouter as never} />);
    await waitFor(() => expect(seen).toContain("inbox"));
    await router().navigate({ to: "/inbox/$id", params: { id: "1" } } as never);
    await waitFor(() => expect(seen).toContain("message"));
    await router().navigate({ to: "/library" } as never);
    await waitFor(() => expect(seen).toContain("library"));
    await settle();
    expect(router().outlets.snapshot().focused).toBe("/_tabs/library");
    expect(hrefs(router(), "/_tabs/inbox")).toEqual(["/inbox", "/inbox/1"]);
    expect(router().state.location.pathname).toBe("/library");
  });

  it("presents a modal from a tab on the root stack, and navigating to a tab route dismisses it", async () => {
    const seen: string[] = [];
    const { getRouter, router } = setup(seen);
    await render(<Root getRouter={getRouter as never} />);
    await waitFor(() => expect(seen).toContain("inbox"));
    await router().navigate({ to: "/inbox/compose" } as never);
    await waitFor(() => expect(seen).toContain("compose"));
    await settle();
    expect(hrefs(router(), "main")).toEqual(["<tabs>", "/inbox/compose"]);
    expect(hrefs(router(), "/_tabs/inbox")).toEqual(["/inbox"]);
    await router().navigate({ to: "/library" } as never);
    await waitFor(() => expect(seen).toContain("library"));
    await settle();
    expect(hrefs(router(), "main")).toEqual(["<tabs>"]);
    expect(router().state.location.pathname).toBe("/library");
  });

  // Popping the tabs screen unmounts the stacks inside it while the outer stack is removing their
  // ancestor fragment; on Android that used to throw "Detach navigation while the Activity is active".
  it("pops a tabs screen whose tab holds a pushed stack, back to the screen below", async () => {
    const seen: string[] = [];
    const { getRouter, router } = setup(seen, "/");
    await render(<Root getRouter={getRouter as never} />);
    await waitFor(() => expect(seen).toContain("home"));
    await router().navigate({ to: "/inbox/$id", params: { id: "1" } } as never);
    await waitFor(() => expect(seen).toContain("message"));
    await settle();
    expect(hrefs(router(), "main")).toEqual(["/", "<tabs>"]);
    router().history.back();
    await settle();
    expect(router().state.location.pathname).toBe("/inbox");
    router().history.back();
    await settle();
    expect(router().state.location.pathname).toBe("/");
    expect(hrefs(router(), "main")).toEqual(["/"]);
  });
});

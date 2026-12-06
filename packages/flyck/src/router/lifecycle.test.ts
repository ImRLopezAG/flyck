import "../../test/register";
import { describe, expect, it } from "vite-plus/test";
import { createRouter } from "./createRouter";
import { createRootRoute, createRoute } from "./route";

const settle = () => new Promise<void>((resolve) => setTimeout(() => resolve(), 10));

function notesTree(events: string[]) {
  const root = createRootRoute();
  const hooks = (name: string) => ({
    onEnter: () => void events.push(`enter ${name}`),
    onLeave: () => void events.push(`leave ${name}`),
  });
  const list = createRoute({ getParentRoute: () => root, path: "notes", ...hooks("/notes") });
  const note = createRoute({ getParentRoute: () => root, path: "notes/$id", ...hooks("/notes/$id") });
  return root.addChildren([list, note]);
}

function tabsTree(events: string[]) {
  const root = createRootRoute();
  const hooks = (name: string) => ({
    onEnter: () => void events.push(`enter ${name}`),
    onLeave: () => void events.push(`leave ${name}`),
  });
  const home = createRoute({ getParentRoute: () => root, path: "/" });
  const tabs = createRoute({ getParentRoute: () => root, id: "_tabs", navigator: "tabs", ...hooks("_tabs") });
  const feed = createRoute({ getParentRoute: () => tabs, path: "feed" });
  const feedIndex = createRoute({ getParentRoute: () => feed, path: "/", ...hooks("/feed/") });
  return root.addChildren([home, tabs.addChildren([feed.addChildren([feedIndex])])]);
}

describe("per-entry route lifecycle", () => {
  it("leaving the tabs screen leaves the tab routes, and coming back enters them again", async () => {
    const events: string[] = [];
    const router = createRouter({ routeTree: tabsTree(events), initialHref: "/" });
    await settle();
    await router.navigate({ to: "/feed" } as never);
    await settle();
    expect(events).toEqual(["enter _tabs", "enter /feed/"]);
    router.history.back();
    await settle();
    expect(events.slice(2)).toEqual(["leave _tabs", "leave /feed/"]);
    await router.navigate({ to: "/feed" } as never);
    await settle();
    expect(events.slice(4)).toEqual(["enter _tabs", "enter /feed/"]);
  });

  it("pushing /notes/42 keeps /notes entered, and popping leaves /notes/42 only", async () => {
    const events: string[] = [];
    const router = createRouter({ routeTree: notesTree(events), initialHref: "/notes" });
    await settle();
    expect(events).toEqual(["enter /notes"]);
    await router.navigate({ to: "/notes/$id", params: { id: "42" } } as never);
    await settle();
    expect(events).toEqual(["enter /notes", "enter /notes/$id"]);
    router.history.back();
    await settle();
    expect(router.state.location.pathname).toBe("/notes");
    expect(events).toEqual(["enter /notes", "enter /notes/$id", "leave /notes/$id"]);
  });

  it("a second router on the same route tree still fires the hooks", async () => {
    const events: string[] = [];
    const routeTree = notesTree(events);
    createRouter({ routeTree, initialHref: "/notes" }).disconnect();
    events.length = 0;
    createRouter({ routeTree, initialHref: "/notes/1" });
    await settle();
    expect(events).toEqual(["enter /notes/$id"]);
  });
});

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

describe("per-entry route lifecycle", () => {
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

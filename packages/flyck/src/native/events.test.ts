import "../../test/register";
import { describe, expect, it, vi } from "vite-plus/test";
import { createRouter } from "../router/createRouter";
import { connectFocus } from "./events";
import { createRootRoute, createRoute } from "../router/route";

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 10));

/** Route options that log each focus and lifecycle event as `<event> <name>`. */
function logged(log: string[], name: string) {
  return {
    onFocus: () => log.push(`focus ${name}`),
    onBlur: () => log.push(`blur ${name}`),
    onEnter: () => log.push(`enter ${name}`),
    onLeave: () => log.push(`leave ${name}`),
  };
}

describe("focus events", () => {
  it("push blurs the screen below without leaving it; pop blurs, then leaves, the popped one", async () => {
    const log: string[] = [];
    const root = createRootRoute();
    const notes = createRoute({ getParentRoute: () => root, path: "notes", ...logged(log, "/notes") } as never);
    const note = createRoute({ getParentRoute: () => root, path: "notes/$id", ...logged(log, "/notes/42") } as never);
    const router = createRouter({ routeTree: root.addChildren([notes, note]), initialHref: "/notes" });
    await settle();
    expect(log).toEqual(["focus /notes", "enter /notes"]);
    log.length = 0;

    await router.navigate({ to: "/notes/$id", params: { id: "42" } } as never);
    await settle();
    expect(log).toEqual(["blur /notes", "focus /notes/42", "enter /notes/42"]);
    log.length = 0;

    router.outlets.nativePopped("main", 1);
    await settle();
    expect(log).toEqual(["blur /notes/42", "focus /notes", "leave /notes/42"]);
  });

  it("switching tabs blurs one tab's screen and focuses the other's, and the first tab keeps its stack", async () => {
    const log: string[] = [];
    const root = createRootRoute({ navigator: "tabs" } as never);
    const notesTab = createRoute({ getParentRoute: () => root, path: "notes" } as never);
    const notesIndex = createRoute({ getParentRoute: () => notesTab, path: "/", ...logged(log, "notes") } as never);
    const note = createRoute({ getParentRoute: () => notesTab, path: "$id", ...logged(log, "note 42") } as never);
    const settingsTab = createRoute({ getParentRoute: () => root, path: "settings" } as never);
    const settings = createRoute({ getParentRoute: () => settingsTab, path: "/", ...logged(log, "settings") } as never);
    const routeTree = root.addChildren([notesTab.addChildren([notesIndex, note]), settingsTab.addChildren([settings])]);
    const router = createRouter({ routeTree, initialHref: "/notes" });
    await settle();
    await router.navigate({ to: "/notes/$id", params: { id: "42" } } as never);
    await settle();
    log.length = 0;

    router.outlets.tabSelected("/settings");
    await settle();
    await router.navigate({ to: "/settings" } as never);
    await settle();
    expect(log.filter((line) => line.startsWith("blur") || line.startsWith("focus"))).toEqual([
      "blur note 42",
      "focus settings",
    ]);
    expect(log).not.toContain("leave note 42");
    log.length = 0;

    router.outlets.tabSelected("/notes");
    await settle();
    expect(log.filter((line) => line.startsWith("blur") || line.startsWith("focus"))).toEqual([
      "blur settings",
      "focus note 42",
    ]);
    expect(router.outlets.snapshot().outlets["/notes"]!.map((entry) => entry.href)).toEqual(["/notes", "/notes/42"]);
  });

  it("isFocused flips when a screen is covered and uncovered", async () => {
    const root = createRootRoute();
    const notes = createRoute({ getParentRoute: () => root, path: "notes" } as never);
    const note = createRoute({ getParentRoute: () => root, path: "notes/$id" } as never);
    const router = createRouter({ routeTree: root.addChildren([notes, note]), initialHref: "/notes" });
    await settle();
    const notesKey = router.outlets.snapshot().outlets.main![0]!.nativeKey;
    expect(router.isFocused(notesKey)).toBe(true);
    await router.navigate({ to: "/notes/$id", params: { id: "1" } } as never);
    await settle();
    expect(router.isFocused(notesKey)).toBe(false);
    router.outlets.nativePopped("main", 1);
    await settle();
    expect(router.isFocused(notesKey)).toBe(true);
  });

  it("an onFocus hook that throws is reported, and the next screen's onFocus still runs", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const failure = new Error("focus failed");
    const second = vi.fn();
    const routesById = {
      "/first": {
        options: {
          onFocus: () => {
            throw failure;
          },
        },
      },
      "/second": { options: { onFocus: second } },
    };
    const entry = (outlet: string) => ({
      nativeKey: outlet,
      status: "committed",
      matches: [{ routeId: `/${outlet}` }],
    });
    const snapshot = { outlets: { first: [entry("first")], second: [entry("second")] } };
    const tree = { snapshot: () => snapshot, subscribe: () => () => {} };
    expect(() => connectFocus({ routesById } as never, tree as never, () => true)).not.toThrow();
    expect(second).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalledWith(expect.stringContaining("/first"), failure);
    error.mockRestore();
  });

  it("an onBlur hook that throws does not stop the newly focused screen's onFocus", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const log: string[] = [];
    const root = createRootRoute();
    const notes = createRoute({
      getParentRoute: () => root,
      path: "notes",
      onBlur: () => {
        throw new Error("blur failed");
      },
    } as never);
    const note = createRoute({
      getParentRoute: () => root,
      path: "notes/$id",
      onFocus: () => log.push("focus note"),
    } as never);
    const router = createRouter({ routeTree: root.addChildren([notes, note]), initialHref: "/notes" });
    await settle();
    await router.navigate({ to: "/notes/$id", params: { id: "1" } } as never);
    await settle();
    expect(log).toEqual(["focus note"]);
    expect(error).toHaveBeenCalledTimes(1);
    error.mockRestore();
  });
});

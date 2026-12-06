import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { AccessibilityState } from "../specs/RouterAccessibility.nitro";
import { createRouter } from "../router/createRouter";
import { createRootRoute, createRoute } from "../router/route";
import { auditIssues, recordControl, resetAudit, subscribeAudit, TAP_TARGET_MINIMUM, tapTargetMinimum } from "./audit";
import { renderedFontSize, resolveMaxFontScale } from "./fontScale";
import { configureAccessibility, getAccessibility, subscribeAccessibility, type AccessibilityHost } from "./state";

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 10));

function fakeHost(initial: Partial<AccessibilityState> = {}) {
  let state: AccessibilityState = {
    screenReader: false,
    reduceMotion: false,
    boldText: false,
    fontScale: 1,
    ...initial,
  };
  const listeners = new Set<(state: AccessibilityState) => void>();
  const focus: { target: string; announcement: string; custom: boolean }[] = [];
  const host: AccessibilityHost = {
    getState: () => state,
    addListener(listener) {
      listeners.add(listener);
      return { remove: () => void listeners.delete(listener) };
    },
    moveFocus: (target, announcement, custom) => void focus.push({ target, announcement, custom }),
  };
  return {
    host,
    focus,
    listeners,
    change(next: Partial<AccessibilityState>) {
      state = { ...state, ...next };
      for (const listener of listeners) listener(state);
    },
  };
}

afterEach(() => {
  configureAccessibility(undefined);
  resetAudit();
});

describe("accessibility state", () => {
  it("reports every setting off at the default size without a native module", () => {
    configureAccessibility(undefined);
    expect(getAccessibility()).toEqual({ screenReader: false, reduceMotion: false, boldText: false, fontScale: 1 });
  });

  it("follows the system live and keeps the same object until a setting changes", () => {
    const fake = fakeHost({ fontScale: 1.3 });
    configureAccessibility(fake.host);
    const first = getAccessibility();
    expect(first.fontScale).toBe(1.3);
    expect(getAccessibility()).toBe(first);
    const seen: boolean[] = [];
    const stop = subscribeAccessibility(() => seen.push(getAccessibility().reduceMotion));
    fake.change({ reduceMotion: true });
    expect(seen).toEqual([true]);
    expect(getAccessibility()).toEqual({ screenReader: false, reduceMotion: true, boldText: false, fontScale: 1.3 });
    fake.change({ reduceMotion: true });
    expect(seen).toEqual([true]);
    stop();
    fake.change({ reduceMotion: false });
    expect(seen).toEqual([true]);
    // One native listener serves every subscriber, and is dropped with the host.
    expect(fake.listeners.size).toBe(1);
    configureAccessibility(undefined);
    expect(fake.listeners.size).toBe(0);
  });

  it("does not call the native side without a screen reader", async () => {
    const fake = fakeHost({ screenReader: false });
    configureAccessibility(fake.host);
    const root = createRootRoute();
    const home = createRoute({ getParentRoute: () => root, path: "/", screen: { title: "Home" } } as never);
    const next = createRoute({ getParentRoute: () => root, path: "next", screen: { title: "Next" } } as never);
    const router = createRouter({ routeTree: root.addChildren([home, next]), initialHref: "/" });
    await settle();
    await router.navigate({ to: "/next" } as never);
    await settle();
    expect(fake.focus).toEqual([]);
  });
});

describe("max font scale", () => {
  it("caps iOS text, which Nitro UI does not scale itself, at the cap", () => {
    expect(renderedFontSize(20, { scale: 2.4, max: 1.6, platform: "ios" })).toBeCloseTo(32);
    expect(renderedFontSize(20, { scale: 1.2, max: 1.6, platform: "ios" })).toBeCloseTo(24);
    expect(renderedFontSize(20, { scale: 2.4, platform: "ios" })).toBeCloseTo(48);
  });

  it("caps Android text, which the platform scales by the system font scale, at the cap", () => {
    // The platform multiplies by 2.4, so the size handed to it is pre-divided.
    expect(renderedFontSize(20, { scale: 2.4, max: 1.6, platform: "android" }) * 2.4).toBeCloseTo(32);
    expect(renderedFontSize(20, { scale: 1.2, max: 1.6, platform: "android" }) * 1.2).toBeCloseTo(24);
    expect(renderedFontSize(20, { scale: 2.4, platform: "android" })).toBe(20);
  });

  it("takes the cap from the closest route that sets one", () => {
    const root = createRootRoute({ a11y: { maxFontScale: 2 } } as never);
    const notes = createRoute({ getParentRoute: () => root, path: "notes", a11y: { maxFontScale: 1.6 } } as never);
    const note = createRoute({ getParentRoute: () => notes, path: "$id" } as never);
    const other = createRoute({ getParentRoute: () => root, path: "other" } as never);
    const router = createRouter({ routeTree: root.addChildren([notes.addChildren([note]), other]), initialHref: "/" });
    const routes = router.routesById as never;
    expect(resolveMaxFontScale(routes, ["__root__", "/notes", "/notes/$id"])).toBe(1.6);
    expect(resolveMaxFontScale(routes, ["__root__", "/other"])).toBe(2);
    expect(resolveMaxFontScale({} as never, ["x"])).toBeUndefined();
  });
});

describe("screen focus on navigation", () => {
  async function appWith(a11y: unknown, hostState: Partial<AccessibilityState> = { screenReader: true }) {
    const fake = fakeHost(hostState);
    configureAccessibility(fake.host);
    const root = createRootRoute();
    const home = createRoute({ getParentRoute: () => root, path: "/", screen: { title: "Home" } } as never);
    const note = createRoute({
      getParentRoute: () => root,
      path: "notes/$id",
      screen: { title: "Note" },
      ...(a11y === undefined ? {} : { a11y }),
    } as never);
    const router = createRouter({ routeTree: root.addChildren([home, note]), initialHref: "/" });
    await settle();
    return { fake, router };
  }

  it("does not move focus for the first screen", async () => {
    const { fake } = await appWith(undefined);
    expect(fake.focus).toEqual([]);
  });

  it("moves focus to the new screen's header and announces its title", async () => {
    const { fake, router } = await appWith(undefined);
    await router.navigate({ to: "/notes/$id", params: { id: "42" } } as never);
    await settle();
    expect(fake.focus).toEqual([{ target: "header", announcement: "Note", custom: false }]);
  });

  it("uses a route's own announcement, which can read its params, and its focus target", async () => {
    const { fake, router } = await appWith({
      announce: ({ params }: { params: { id: string } }) => `Note number ${params.id}`,
      focus: "firstElement",
    });
    await router.navigate({ to: "/notes/$id", params: { id: "42" } } as never);
    await settle();
    expect(fake.focus).toEqual([{ target: "firstElement", announcement: "Note number 42", custom: true }]);
  });

  it("announces a fixed string, and says nothing with announce: false", async () => {
    const fixed = await appWith({ announce: "Opened a note" });
    await fixed.router.navigate({ to: "/notes/$id", params: { id: "1" } } as never);
    await settle();
    expect(fixed.fake.focus).toEqual([{ target: "header", announcement: "Opened a note", custom: true }]);

    const silent = await appWith({ announce: false, focus: "none" });
    await silent.router.navigate({ to: "/notes/$id", params: { id: "1" } } as never);
    await settle();
    expect(silent.fake.focus).toEqual([]);
  });

  it("stops when the router disconnects", async () => {
    const { fake, router } = await appWith(undefined);
    router.disconnect();
    await router.navigate({ to: "/notes/$id", params: { id: "1" } } as never).catch(() => {});
    await settle();
    expect(fake.focus).toEqual([]);
  });
});

describe("accessibility audit", () => {
  it("flags an unlabeled button", () => {
    recordControl("a", { kind: "Button", label: "" });
    recordControl("b", { kind: "Button", label: "Save" });
    expect(auditIssues()).toEqual([{ id: "a", kind: "Button", issue: "missing-label" }]);
  });

  it("treats a missing and a blank label alike, and an icon-only button needs one too", () => {
    recordControl("a", { kind: "Switch", label: undefined });
    recordControl("b", { kind: "IconButton", label: "   " });
    expect(auditIssues().map((issue) => issue.id)).toEqual(["a", "b"]);
  });

  it("asks 48dp of Android tap targets and 44 points of iOS ones", () => {
    expect(tapTargetMinimum("android")).toBe(48);
    expect(tapTargetMinimum("ios")).toBe(44);
  });

  it("flags a 30-point tap target and leaves 44 alone", () => {
    expect(TAP_TARGET_MINIMUM).toBe(44);
    recordControl("small", { kind: "Button", label: "Edit", width: 30, height: 30 });
    recordControl("wide", { kind: "Button", label: "Edit", width: 120, height: 30 });
    recordControl("ok", { kind: "Button", label: "Edit", width: 44, height: 44 });
    recordControl("unknown", { kind: "Button", label: "Edit" });
    expect(auditIssues()).toEqual([
      { id: "small", kind: "Button", issue: "small-target", width: 30, height: 30 },
      { id: "wide", kind: "Button", issue: "small-target", width: 120, height: 30 },
    ]);
  });

  it("reports both problems for one control, and forgets a control that unmounts", () => {
    const forget = recordControl("x", { kind: "Button", label: "", width: 20, height: 20 });
    expect(auditIssues().map((issue) => issue.issue)).toEqual(["missing-label", "small-target"]);
    forget();
    expect(auditIssues()).toEqual([]);
  });

  it("notifies when the set of controls changes", () => {
    const changed = vi.fn();
    const stop = subscribeAudit(changed);
    const forget = recordControl("x", { kind: "Button", label: "" });
    forget();
    stop();
    expect(changed).toHaveBeenCalledTimes(2);
  });
});

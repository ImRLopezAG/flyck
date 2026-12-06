import "../../test/register";
import type { AnyRoute, AnyRouteMatch } from "@tanstack/router-core";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { createRouter } from "../router/createRouter";
import { createRootRoute, createRoute } from "../router/route";
import { configureKeyboard, keyboardPadding, screenKeyboard, scrollDismissMode } from "./keyboard";

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 10));

function app(options: { root?: object; form?: object; details?: object } = {}) {
  const root = createRootRoute(options.root as never);
  const home = createRoute({ getParentRoute: () => root, path: "/" } as never);
  const form = createRoute({ getParentRoute: () => root, path: "form", ...options.form } as never);
  const details = createRoute({ getParentRoute: () => root, path: "form/details", ...options.details } as never);
  const router = createRouter({ routeTree: root.addChildren([home, form, details]), initialHref: "/form" });
  return { router, routes: router.routesById as Record<string, AnyRoute> };
}

function fakeKeyboard() {
  const calls: number[] = [];
  configureKeyboard({ dismiss: () => void calls.push(Date.now()) });
  return calls;
}

afterEach(() => configureKeyboard(undefined));

describe("route keyboard options", () => {
  it("dismiss the keyboard on navigation by default", async () => {
    const calls = fakeKeyboard();
    const { router } = app();
    await settle();
    expect(calls).toHaveLength(0);
    await router.navigate({ to: "/form/details" } as never);
    await settle();
    expect(calls).toHaveLength(1);
  });

  it("keep the keyboard up when the screen being left sets dismissOnNavigate to false", async () => {
    const calls = fakeKeyboard();
    const { router } = app({ form: { keyboard: { dismissOnNavigate: false } } });
    await settle();
    await router.navigate({ to: "/form/details" } as never);
    await settle();
    expect(calls).toHaveLength(0);
  });

  it("let a child override its parents, with __root setting the default", async () => {
    const { router, routes } = app({
      root: { keyboard: { avoid: "inset", dismissOnScroll: "interactive" } },
      form: { keyboard: { avoid: "none" } },
    });
    await settle();
    const matches = router.state.matches as readonly AnyRouteMatch[];
    expect(screenKeyboard(routes, matches)).toEqual({
      avoid: "none",
      dismissOnScroll: "interactive",
      dismissOnNavigate: true,
    });
  });

  it("add the keyboard inset to the bottom padding only with avoid inset", () => {
    expect(keyboardPadding({ avoid: "inset", dismissOnNavigate: true }, 300)).toBe(300);
    expect(keyboardPadding({ avoid: "none", dismissOnNavigate: true }, 300)).toBe(0);
    expect(keyboardPadding({ dismissOnNavigate: true }, 300)).toBe(0);
  });

  it("map dismissOnScroll onto the scroll view's keyboard dismiss mode", () => {
    expect(scrollDismissMode({ dismissOnNavigate: true })).toBe("none");
    expect(scrollDismissMode({ dismissOnNavigate: true, dismissOnScroll: true })).toBe("onDrag");
    expect(scrollDismissMode({ dismissOnNavigate: true, dismissOnScroll: false })).toBe("none");
    expect(scrollDismissMode({ dismissOnNavigate: true, dismissOnScroll: "interactive" })).toBe("interactive");
  });
});

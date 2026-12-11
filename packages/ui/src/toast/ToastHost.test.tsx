import "../../test/register";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { act, create } from "react-test-renderer";
import { renderedTaps, renderedTexts } from "../../test/stubs/nitro-ui-renderer";
import { createRouter } from "flyck";
import { createRootRoute, createRoute } from "flyck";
import { toastQueue } from "./index";
import { resolveToast } from "flyck/kit";
import { ToastStack } from "./ToastHost";

function clear() {
  for (const entry of [...toastQueue.visible()]) toastQueue.dismiss(entry.id);
}
afterEach(clear);

const render = (position: "top" | "bottom" = "top") =>
  renderToString(createElement(ToastStack, { position, fillsScreen: true, reduceMotion: true }));

const tapsFrom = (start: number) => renderedTaps.slice(start);

describe("ToastStack", () => {
  it("renders the toasts at its position with their title, description and action", () => {
    const onPress = vi.fn();
    toastQueue.show(
      resolveToast({
        call: { title: "Deleted", description: "1 note", action: { label: "Undo", onPress }, duration: "infinite" },
      }),
      3,
    );
    toastQueue.show(resolveToast({ call: { title: "Elsewhere", position: "bottom", duration: "infinite" } }), 3);
    const before = renderedTaps.length;
    const html = render();
    expect(html).toContain("Deleted");
    expect(html).toContain("1 note");
    expect(html).toContain("Undo");
    expect(html).not.toContain("Elsewhere");
    // The card's tap, then the action's.
    tapsFrom(before)[1]!.onTap!();
    expect(onPress).toHaveBeenCalledOnce();
    expect(toastQueue.visible().map((entry) => entry.toast.title)).toEqual(["Elsewhere"]);
  });

  it("a tap on a toast with a target dismisses it and navigates there", async () => {
    const root = createRootRoute();
    const home = createRoute({ getParentRoute: () => root, path: "/" });
    const note = createRoute({ getParentRoute: () => root, path: "notes/$id" });
    const router = createRouter({ routeTree: root.addChildren([home, note]) } as never);
    await router.load();
    toastQueue.show(resolveToast({ call: { title: "Open", href: "/notes/42", duration: "infinite" } }), 3);
    const before = renderedTaps.length;
    render();
    tapsFrom(before)[0]!.onTap!();
    await new Promise<void>((resolve) => setTimeout(resolve, 20));
    expect(toastQueue.visible()).toEqual([]);
    expect(router.state.location.pathname).toBe("/notes/42");
  });

  it("renders a custom toast's tree, whose dismiss closes it", () => {
    let dismiss: (() => void) | undefined;
    const Custom = (props: { label: string; dismiss: () => void }) => {
      dismiss = props.dismiss;
      return createElement("text", null, props.label);
    };
    const resolved = resolveToast({ call: { props: { label: "Custom body" }, duration: "infinite" } });
    resolved.render = Custom;
    toastQueue.show(resolved, 3);
    expect(render()).toContain("Custom body");
    dismiss!();
    expect(toastQueue.visible()).toEqual([]);
  });
});

describe("ToastStack across windows", () => {
  const app = async () => {
    const root = createRootRoute();
    const home = createRoute({ getParentRoute: () => root, path: "/" });
    const note = createRoute({ getParentRoute: () => root, path: "notes/$id" });
    const router = createRouter({ routeTree: root.addChildren([home, note]) } as never);
    await router.load();
    return router;
  };

  it("a window's stack shows only the toasts raised from its router", async () => {
    const a = await app();
    const b = await app();
    toastQueue.show(resolveToast({ call: { title: "From A", duration: "infinite" } }), 3, a as never);
    toastQueue.show(resolveToast({ call: { title: "From B", duration: "infinite" } }), 3, b as never);
    const html = renderToString(
      createElement(ToastStack, { position: "top", fillsScreen: true, reduceMotion: true, router: a }),
    );
    expect(html).toContain("From A");
    expect(html).not.toContain("From B");
  });

  it("a tap navigates the router the toast was raised from, not the newest", async () => {
    const a = await app();
    const b = await app();
    toastQueue.show(resolveToast({ call: { title: "Open", href: "/notes/7", duration: "infinite" } }), 3, a as never);
    const before = renderedTaps.length;
    render();
    tapsFrom(before)[0]!.onTap!();
    await new Promise<void>((resolve) => setTimeout(resolve, 20));
    expect(a.state.location.pathname).toBe("/notes/7");
    expect(b.state.location.pathname).toBe("/");
  });
});

describe("ToastStack render counts", () => {
  it("a toast at another position renders none of this stack's cards again", async () => {
    Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
    let renderer: ReturnType<typeof create> | undefined;
    await act(async () => {
      toastQueue.show(resolveToast({ call: { title: "Saved", duration: "infinite" } }), 3);
      renderer = create(createElement(ToastStack, { position: "top", fillsScreen: true, reduceMotion: true }));
    });
    const before = renderedTexts.length;
    await act(async () => {
      toastQueue.show(resolveToast({ call: { title: "Below", position: "bottom", duration: "infinite" } }), 3);
    });
    // Before ToastCard was memoized, the top card's title rendered again here (1).
    expect(renderedTexts.length - before).toBe(0);
    await act(async () => renderer!.unmount());
  });
});

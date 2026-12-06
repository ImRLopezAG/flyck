import "../../../test/register";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { renderedTaps } from "../../../test/stubs/nitro-ui-renderer";
import { createRouter } from "../../router/createRouter";
import { createRootRoute, createRoute } from "../../router/route";
import { toastQueue } from "./index";
import { resolveToast } from "../../toast/resolve";
import { slideToastIn, ToastStack } from "./ToastHost";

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

describe("slideToastIn", () => {
  it("starts the slide from the toast's edge to its place", () => {
    const steps: string[] = [];
    const view = {
      set opacity(value: number) {
        steps.push(`opacity ${value}`);
      },
      setTranslation: (x: number, y: number) => steps.push(`translate ${x},${y}`),
      animate: (_duration: number, _curve: unknown, animations: () => void) => {
        steps.push("animate");
        return {
          startAnimation: () => {
            steps.push("start");
            animations();
          },
        };
      },
    };
    slideToastIn(view as never, "top");
    expect(steps).toEqual(["opacity 0", "translate 0,-24", "animate", "start", "opacity 1", "translate 0,0"]);
  });
});

import "../test/register";
import { Platform } from "nitro-ui-core";
import { createElement, createRef } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { renderedNativeViews, renderedTaps } from "../test/stubs/nitro-ui-renderer";
import { resolveToast } from "flyck/kit";
import { ContextMenu, LoadingIndicator, SwipeActions } from "./index";
import { toastQueue } from "./toast/index";
import { ToastStack } from "./toast/ToastHost";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let renderer: ReactTestRenderer | undefined;
afterEach(() => {
  act(() => renderer?.unmount());
  renderer = undefined;
  for (const entry of [...toastQueue.visible()]) toastQueue.dismiss(entry.id);
});

const lastProps = () => renderedNativeViews.at(-1)!.props;

describe("LoadingIndicator", () => {
  it("is Material's expressive spinner on Android, and an app's variant still wins", () => {
    Platform.OS = "android";
    try {
      renderToString(<LoadingIndicator />);
      expect(lastProps()).toMatchObject({ progress: -1, variant: "loading" });
      renderToString(<LoadingIndicator android={{ variant: "circular" }} />);
      expect(lastProps()).toMatchObject({ variant: "circular" });
    } finally {
      Platform.OS = "ios";
    }
    renderToString(<LoadingIndicator />);
    expect(lastProps()).toMatchObject({ variant: "" });
  });
});

describe("row wrappers", () => {
  it("SwipeActions and ContextMenu hand the native view to the app's ref too", () => {
    const native = { getFrame: () => ({ height: 44 }) };
    for (const element of [
      (ref: object) => <SwipeActions {...({ ref } as object)} />,
      (ref: object) => <ContextMenu items={[]} {...({ ref } as object)} />,
    ]) {
      const ref = createRef<unknown>();
      renderToString(element(ref));
      (lastProps().ref as (view: unknown) => void)(native);
      expect(ref.current).toBe(native);
    }
  });
});

describe("ToastStack", () => {
  it("a re-render makes no new tap recognisers", () => {
    toastQueue.show(
      resolveToast({ call: { title: "Saved", action: { label: "Undo", onPress() {} }, duration: "infinite" } }),
      3,
    );
    const stack = () => createElement(ToastStack, { position: "top", fillsScreen: true, reduceMotion: true });
    act(() => {
      renderer = create(stack());
    });
    const before = renderedTaps.length;
    act(() => renderer!.update(stack()));
    expect(renderedTaps.length).toBe(before);
  });
});

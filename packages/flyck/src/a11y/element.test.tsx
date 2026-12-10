import { afterEach, describe, expect, it } from "vite-plus/test";
import { createElement } from "react";
import { act, create } from "react-test-renderer";
import { AccessibleView } from "./element";
import { configureAccessibility, type AccessibilityHost } from "./state";

const state = { screenReader: false, reduceMotion: false, boldText: false, fontScale: 1 };

function host() {
  const calls: { view: unknown; label: string; hint: string; button: boolean }[] = [];
  const fake: AccessibilityHost & { setElement: (...args: never[]) => void } = {
    getState: () => state,
    addListener: () => ({ remove: () => {} }),
    moveFocus: () => {},
    setElement: ((view: unknown, label: string, hint: string, button: boolean) =>
      void calls.push({ view, label, hint, button })) as never,
  } as never;
  return { fake, calls };
}

afterEach(() => configureAccessibility(undefined));

describe("AccessibleView", () => {
  it("gives its native view the label, hint and button role, and updates them", async () => {
    const { fake, calls } = host();
    configureAccessibility(fake);
    const native = { id: "view" };
    let renderer!: ReturnType<typeof create>;
    await act(async () => {
      renderer = create(
        createElement(AccessibleView, { accessibilityLabel: "Maya, 2 unread", accessibilityRole: "button" }),
        { createNodeMock: () => native },
      );
    });
    expect(calls.at(-1)).toEqual({ view: native, label: "Maya, 2 unread", hint: "", button: true });
    await act(async () => {
      renderer.update(
        createElement(AccessibleView, { accessibilityLabel: "Maya", accessibilityHint: "Opens the chat" }),
      );
    });
    expect(calls.at(-1)).toEqual({ view: native, label: "Maya", hint: "Opens the chat", button: false });
  });
});

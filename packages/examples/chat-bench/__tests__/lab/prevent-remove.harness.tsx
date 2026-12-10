import { createRef } from "react";
import { beforeEach, describe, expect, it, render, waitFor } from "nitro-ui-harness";
import { PreventLab, preventLab } from "./fixtures/PreventLab";

// The #933 patch: a screen that prevents removal turns each native removal attempt (back button,
// back swipe, Android Back, sheet swipe-down) into a pop from JavaScript, which `usePreventRemove`
// blocks. The harness cannot perform native gestures, so these cases send the pop an attempt
// sends; the gestures themselves run on the simulator and emulator.

type State = { key: string; index: number; routes: { name: string; key: string }[] };
type Container = { dispatch(action: object): void; getRootState(): State; isReady(): boolean };

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
// UIKit reports a pop on its transition's didShow, after the animation.
const settle = () => pause(1200);

async function mountAt(screen: "Guarded" | "GuardedSheet") {
  const ref = createRef<Container>();
  await render(<PreventLab containerRef={ref} />);
  await waitFor(() => expect(ref.current?.isReady()).toBe(true));
  ref.current!.dispatch({ type: "NAVIGATE", payload: { name: screen } });
  await settle();
  const state = ref.current!.getRootState();
  expect(state.routes.map((route) => route.name)).toEqual(["Home", screen]);
  return { ref, guardedKey: state.routes[1]!.key, stackKey: state.key };
}

const names = (ref: { current: Container | null }) => ref.current!.getRootState().routes.map((route) => route.name);

/** What the patched stack dispatches when the user tries to remove a prevented screen. */
const attempt = (ref: { current: Container | null }, source: string, target: string) =>
  ref.current!.dispatch({ type: "POP", payload: { count: 1 }, source, target });

describe("prevent-remove", () => {
  beforeEach(() => preventLab.reset());

  it("a removal attempt on a prevented card is blocked and reaches beforeRemove", async () => {
    const { ref, guardedKey, stackKey } = await mountAt("Guarded");
    attempt(ref, guardedKey, stackKey);
    await settle();
    expect(names(ref)).toEqual(["Home", "Guarded"]);
    expect(preventLab.get().attempts).toBe(1);
    expect(preventLab.get().beforeRemove).toBe(1);
  });

  it("after prevention is lifted, back pops and the native stack follows", async () => {
    const { ref, guardedKey, stackKey } = await mountAt("Guarded");
    preventLab.setPrevent(false);
    await pause(100);
    attempt(ref, guardedKey, stackKey);
    await settle();
    expect(names(ref)).toEqual(["Home"]);
    expect(preventLab.get().attempts).toBe(0);
  });

  it("a removal attempt on a prevented sheet is blocked", async () => {
    const { ref, guardedKey, stackKey } = await mountAt("GuardedSheet");
    attempt(ref, guardedKey, stackKey);
    await settle();
    expect(names(ref)).toEqual(["Home", "GuardedSheet"]);
    expect(preventLab.get().attempts).toBe(1);
  });
});

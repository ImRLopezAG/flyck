import { createRef } from "react";
import { NitroModules } from "nitro-core";
import { expect, it, render, waitFor } from "nitro-ui-harness";
import { AnimationCurve, View, type ViewRef } from "nitro-ui-renderer";
import { configureAccessibility } from "flyck/kit";
import { Motion, animate, animateLayout, motionPresets, stagger } from "flyck/motion";

const Accessibility = NitroModules.getHybridClass("flyck.RouterAccessibility") as new () => {
  getState(): { reduceMotion: boolean; screenReader: boolean };
};
const preferences = new Accessibility().getState();
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const box = { width: 64, height: 64 };
const paint = { background: "#0d9488" } as const;

it("runs native timing, cancels a delay and returns to the measured layout", async () => {
  const ref = createRef<ViewRef>();
  await render(<View ref={ref} layout={box} style={paint} />);
  await waitFor(() => expect(ref.current?.getFrameInWindow().width).toBeGreaterThan(0));
  const view = ref.current!;
  const frame = view.getFrameInWindow();
  const animator = view.animate(0.12, AnimationCurve.Linear, () => {
    view.opacity = 0.5;
  });
  let ends = 0;
  animator.onEnd(() => {
    ends++;
  });
  animator.startAnimation();
  await waitFor(() => expect(ends).toBe(1));
  expect(view.opacity).toBeCloseTo(0.5, 1);
  const cancel = animate(view, { opacity: 0.1 }, { delay: stagger(4), duration: 0.1 });
  cancel();
  cancel();
  animate(view, { opacity: 1 }, { duration: 0 });
  const stop = animateLayout(view, { ...frame, x: frame.x + 50, width: frame.width / 2 }, { duration: 0.15 });
  await sleep(400);
  expect(view.opacity).toBeCloseTo(1, 1);
  expect(view.getFrameInWindow().x).toBeCloseTo(frame.x, 0);
  expect(ends).toBe(1);
  stop();
});

it("interrupts an exit, then completes a single spring exit and unmounts the child", async () => {
  let exits = 0;
  const child = createRef<ViewRef>();
  const draw = (present: boolean) => (
    <Motion.View
      {...motionPresets.pop}
      layout={box}
      present={present}
      onExitComplete={() => {
        exits++;
      }}
    >
      <View ref={child} layout={box} style={paint} />
    </Motion.View>
  );
  const root = await render(draw(true));
  await sleep(400);
  await root.rerender(draw(false));
  await root.rerender(draw(true));
  await sleep(500);
  expect(exits).toBe(preferences.reduceMotion ? 1 : 0);
  expect(child.current).not.toBeNull();
  await root.rerender(draw(false));
  await waitFor(() => expect(exits).toBe(preferences.reduceMotion ? 2 : 1), { timeout: 3000 });
  await waitFor(() => expect(child.current).toBeNull());
});

it("captures a native view, excludes private content and replaces a shared gradient", async () => {
  const ref = createRef<ViewRef>();
  const draw = (active: boolean) => (
    <View layout={{ flex: 1, padding: 32 }}>
      <View ref={ref} layout={box} style={paint} />
      <Motion.View
        key={String(active)}
        sharedId="cover"
        layout={{ ...box, marginLeft: active ? 100 : 0 }}
        animate={{ opacity: 1 }}
      >
        <Motion.Gradient
          active={active}
          from={{ type: "linear-gradient", colors: ["#14b8a6", "#0369a1"] }}
          to={{ type: "linear-gradient", colors: ["#7c3aed", "#db2777"] }}
        />
      </Motion.View>
    </View>
  );
  const root = await render(draw(false));
  await waitFor(() => expect(ref.current?.getFrameInWindow().width).toBeGreaterThan(0));
  const Snapshot = NitroModules.getHybridClass("flyck.SharedSnapshot") as new () => {
    capture(view: ViewRef): boolean;
    setSensitive(view: ViewRef, sensitive: boolean): void;
    cancel(): void;
  };
  const snapshot = new Snapshot();
  const view = ref.current!;
  snapshot.setSensitive(view, true);
  expect(snapshot.capture(view)).toBe(false);
  snapshot.setSensitive(view, false);
  expect(snapshot.capture(view)).toBe(!preferences.reduceMotion && !preferences.screenReader);
  snapshot.cancel();
  await root.rerender(draw(true));
  await sleep(350);
  await root.rerender(draw(false));
  await sleep(350);
  expect(ref.current).not.toBeNull();
});

it("skips a delayed exit when reduced motion is requested", async () => {
  configureAccessibility({
    getState: () => ({ reduceMotion: true, screenReader: false, fontScale: 1, boldText: false }),
    addListener: () => ({ remove() {} }),
    moveFocus() {},
  });
  try {
    const child = createRef<ViewRef>();
    let exits = 0;
    const draw = (present: boolean) => (
      <Motion.View
        {...motionPresets.fade}
        present={present}
        transition={{ delay: 2, duration: 1 }}
        onExitComplete={() => {
          exits++;
        }}
      >
        <View ref={child} layout={box} style={paint} />
      </Motion.View>
    );
    const root = await render(draw(true));
    expect(child.current).not.toBeNull();
    await root.rerender(draw(false));
    await waitFor(() => expect(child.current).toBeNull(), { timeout: 500 });
    expect(exits).toBe(1);
    await root.unmount();
  } finally {
    configureAccessibility(undefined);
  }
});

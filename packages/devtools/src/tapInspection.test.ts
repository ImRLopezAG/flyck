import { describe, expect, it, vi } from "vite-plus/test";
import type { InspectedHit, InspectedNativeView, TapPoint } from "flyck/kit";
import type { StyledViewSnapshot } from "./styles";
import {
  createTapInspection,
  sanitizeNativeView,
  UNAVAILABLE_REASON,
  type StyledViewHandle,
  type TapInspectorHost,
} from "./tapInspection";

const nativeView = (overrides: Partial<InspectedNativeView> = {}): InspectedNativeView => ({
  attached: true,
  frame: { x: 16, y: 120, width: 343, height: 44 },
  nativeClass: "UIView",
  hidden: false,
  alpha: 1,
  accessibility: { element: false, role: "none", secure: false },
  ...overrides,
});

/** A native inspector whose taps and hit-test answers the test sends by hand. */
function fakeHost() {
  const taps: ((point: TapPoint) => void)[] = [];
  const removed: number[] = [];
  const answers: { resolve: (hit: InspectedHit) => void; reject: (error: Error) => void; candidates: unknown[] }[] = [];
  const host: TapInspectorHost = {
    captureTap(onTap) {
      const index = taps.push(onTap) - 1;
      return { remove: () => void removed.push(index) };
    },
    hitTest(_x, _y, candidates) {
      return new Promise((resolve, reject) => answers.push({ resolve, reject, candidates }));
    },
  };
  return { host, taps, removed, answers };
}

const snapshotOf = (id: string): StyledViewSnapshot => ({ id, component: "View", className: `cls-${id}` });

function setup(views: Record<string, unknown> = { outer: { name: "outer" }, inner: { name: "inner" } }) {
  const fake = fakeHost();
  const mounted = new Map(Object.entries(views));
  const load = vi.fn(() => fake.host);
  const onChange = vi.fn();
  const inspection = createTapInspection({
    host: load,
    handles: (): StyledViewHandle[] => [...mounted.keys()].map((id) => ({ id, view: () => mounted.get(id) ?? null })),
    snapshot: (id) => (mounted.has(id) ? snapshotOf(id) : undefined),
    onChange,
    now: () => 1000,
  });
  return { ...fake, mounted, load, onChange, inspection };
}

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

describe("tap inspection", () => {
  it("disarms an unanswered capture and ignores its late tap", () => {
    vi.useFakeTimers();
    try {
      const { inspection, taps, removed, answers } = setup();
      inspection.start();
      vi.advanceTimersByTime(30_000);
      expect(inspection.state()?.active).toBe(false);
      expect(removed).toHaveLength(1);
      taps[0]!({ x: 2, y: 3 });
      expect(answers).toHaveLength(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("loads nothing native and reports nothing until the first pick", () => {
    const { inspection, load, taps } = setup();
    expect(inspection.state()).toBeUndefined();
    expect(load).not.toHaveBeenCalled();
    inspection.start();
    expect(load).toHaveBeenCalledTimes(1);
    expect(taps).toHaveLength(1);
    expect(inspection.state()).toEqual({ active: true });
    // A second start while waiting does not stack captures.
    inspection.start();
    expect(taps).toHaveLength(1);
  });

  it("reports the innermost styled view holding a nested tap, with its geometry and accessibility", async () => {
    const { inspection, taps, answers, onChange } = setup();
    inspection.start();
    taps[0]!({ x: 40.04, y: 130.96 });
    expect(inspection.state()?.active).toBe(false);
    // Candidates go to the native side in mount order.
    expect(answers[0]!.candidates).toEqual([{ name: "outer" }, { name: "inner" }]);
    answers[0]!.resolve({
      candidate: 1,
      hit: nativeView({ nativeClass: "UILabel", frame: { x: 24, y: 128, width: 80, height: 20 } }),
      target: nativeView({ accessibility: { element: true, label: "Send", role: "button", secure: false } }),
    });
    await settle();
    expect(inspection.state()).toEqual({
      active: false,
      result: {
        at: 1000,
        point: { x: 40, y: 131 },
        target: {
          ...snapshotOf("inner"),
          native: {
            attached: true,
            frame: { x: 16, y: 120, width: 343, height: 44 },
            nativeClass: "UIView",
            hidden: false,
            alpha: 1,
            accessibility: { element: true, label: "Send", role: "button", secure: false },
          },
        },
        hit: expect.objectContaining({ nativeClass: "UILabel" }),
      },
    });
    expect(onChange).toHaveBeenCalled();
  });

  it("skips views that already detached, so candidate indexes still name the right view", async () => {
    const { inspection, taps, answers, mounted } = setup({ gone: null, kept: { name: "kept" } });
    inspection.start();
    taps[0]!({ x: 1, y: 1 });
    expect(answers[0]!.candidates).toEqual([{ name: "kept" }]);
    answers[0]!.resolve({ candidate: 0, hit: nativeView(), target: nativeView() });
    await settle();
    expect(inspection.state()?.result?.target?.id).toBe("kept");
    expect(mounted.size).toBe(2);
  });

  it("calls a target stale when its view unmounted while the hit test ran", async () => {
    const { inspection, taps, answers, mounted } = setup();
    inspection.start();
    taps[0]!({ x: 1, y: 1 });
    mounted.delete("inner");
    answers[0]!.resolve({ candidate: 1, hit: nativeView(), target: nativeView() });
    await settle();
    const result = inspection.state()?.result;
    expect(result?.target).toBeUndefined();
    expect(result?.missing).toBe("stale");
  });

  it("says when no styled view holds the spot, and when the hit test fails", async () => {
    const { inspection, taps, answers } = setup();
    inspection.start();
    taps[0]!({ x: 1, y: 1 });
    answers[0]!.resolve({ candidate: -1, hit: nativeView({ nativeClass: "UIWindow" }) });
    await settle();
    expect(inspection.state()?.result).toMatchObject({ missing: "unstyled", hit: { nativeClass: "UIWindow" } });
    inspection.start();
    // A new pick clears the last result while it waits.
    expect(inspection.state()).toEqual({ active: true });
    taps[1]!({ x: 1, y: 1 });
    answers[1]!.reject(new Error("no window"));
    await settle();
    expect(inspection.state()?.result).toEqual({ at: 1000, point: { x: 1, y: 1 }, missing: "failed" });
  });

  it("exits without a tap: the native capture is removed and a late tap is ignored", () => {
    const { inspection, taps, removed, answers, onChange } = setup();
    inspection.start();
    onChange.mockClear();
    inspection.stop();
    expect(removed).toEqual([0]);
    expect(inspection.state()).toEqual({ active: false });
    expect(onChange).toHaveBeenCalledTimes(1);
    taps[0]!({ x: 1, y: 1 });
    expect(answers).toHaveLength(0);
  });

  it("drops a hit-test answer that returns after the pick was stopped or replaced", async () => {
    const { inspection, taps, answers } = setup();
    inspection.start();
    taps[0]!({ x: 1, y: 1 });
    inspection.stop();
    answers[0]!.resolve({ candidate: 0, hit: nativeView(), target: nativeView() });
    await settle();
    expect(inspection.state()?.result).toBeUndefined();
  });

  it("releases the capture, the result and the native inspector on dispose", async () => {
    const { inspection, taps, answers, removed, load } = setup();
    inspection.start();
    taps[0]!({ x: 1, y: 1 });
    const candidates = answers[0]!.candidates;
    answers[0]!.resolve({ candidate: 0, hit: nativeView(), target: nativeView() });
    await settle();
    // The views passed to the native side are not kept past the hit test.
    expect(candidates).toHaveLength(0);
    inspection.start();
    inspection.dispose();
    expect(removed).toEqual([1]);
    expect(inspection.state()).toEqual({ active: false });
    taps[1]!({ x: 1, y: 1 });
    expect(answers).toHaveLength(1);
    inspection.start();
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("says why picking is unavailable without the native module", () => {
    const onChange = vi.fn();
    const inspection = createTapInspection({
      host: () => undefined,
      handles: () => [],
      snapshot: () => undefined,
      onChange,
    });
    inspection.start();
    expect(inspection.state()).toEqual({ active: false, unavailable: UNAVAILABLE_REASON });
    expect(onChange).toHaveBeenCalledTimes(1);
  });
});

describe("sanitizeNativeView", () => {
  it("cuts accessibility text short, rounds numbers and reads unknown roles as none", () => {
    const report = sanitizeNativeView(
      nativeView({
        frame: { x: Number.NaN, y: 1.26, width: Infinity, height: 2 },
        alpha: 0.333,
        nativeClass: "C".repeat(500),
        accessibility: { element: true, label: "L".repeat(200), hint: "", role: "slider", secure: false },
      }),
    );
    expect(report.frame).toEqual({ x: 0, y: 1.3, width: 0, height: 2 });
    expect(report.alpha).toBe(0.3);
    expect(report.nativeClass).toHaveLength(120);
    expect(report.accessibility).toEqual({ element: true, label: "L".repeat(80), role: "none", secure: false });
  });

  it("drops the label and hint of secure text entry even when the native side sent one", () => {
    const report = sanitizeNativeView(
      nativeView({ accessibility: { element: true, label: "hunter2", hint: "Password", role: "text", secure: true } }),
    );
    expect(report.accessibility).toEqual({ element: true, role: "text", secure: true });
  });
});

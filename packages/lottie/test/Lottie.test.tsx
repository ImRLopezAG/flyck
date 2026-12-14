import { createRef } from "react";
import { act, create } from "react-test-renderer";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { fakeHybridClasses } from "./stubs/nitro-core";
import { fakeViews } from "./stubs/nitro-ui-renderer";
import { settings } from "./stubs/flyck";
import { Lottie, type LottieRef, type LottieProps } from "../src";

class Host {
  progress = 0;
  play = vi.fn<(run: number) => void>();
  pause = vi.fn();
  seek = vi.fn((value: number) => {
    this.progress = value;
  });
  onReady!: () => void;
  onFinish!: (run: number) => void;
  onFailure!: (message: string) => void;
}
fakeHybridClasses["flyck_lottie.FlyckLottieView"] = Host;
afterEach(() => {
  settings.reduceMotion = false;
  fakeViews.length = 0;
});
const source = { layers: [] };
function render(props: Partial<LottieProps> = {}) {
  const ref = createRef<LottieRef>();
  let tree!: ReturnType<typeof create>;
  const element = (next: Partial<LottieProps>) => <Lottie ref={ref} source={source} {...props} {...next} />;
  act(() => {
    tree = create(element({}));
  });
  return {
    ref,
    host: fakeViews.at(-1) as unknown as Host,
    update: (next: Partial<LottieProps>) => act(() => tree.update(element(next))),
    unmount: () => act(() => tree.unmount()),
  };
}
it("queues autoplay and ignores late completions after pause, resume and cancel", () => {
  const onComplete = vi.fn(),
    onCancel = vi.fn();
  const { host, ref } = render({ autoplay: true, onComplete, onCancel });
  expect(host.play).not.toHaveBeenCalled();
  host.onReady();
  const first = host.play.mock.calls[0]![0];
  ref.current!.pause();
  ref.current!.play();
  host.onFinish(first);
  expect(onComplete).not.toHaveBeenCalled();
  ref.current!.cancel();
  ref.current!.cancel();
  expect(onCancel).toHaveBeenCalledTimes(1);
  ref.current!.play();
  const last = host.play.mock.calls.at(-1)![0];
  host.onFinish(last);
  host.onFinish(last);
  expect(onComplete).toHaveBeenCalledTimes(1);
});
it("clamps static progress and prevents motion while reduced", () => {
  const { host, ref, update } = render({ progress: 2, autoplay: true });
  host.onReady();
  expect(host.progress).toBe(1);
  ref.current!.play();
  expect(host.play).not.toHaveBeenCalled();
  update({ progress: undefined });
  ref.current!.play();
  expect(host.play).toHaveBeenCalled();
  settings.reduceMotion = true;
  update({ progress: undefined });
  expect(host.progress).toBe(1);
  ref.current!.play();
  expect(host.play).toHaveBeenCalledTimes(1);
});
it("keeps the last seek before readiness and reports decode failures", () => {
  const onError = vi.fn();
  const { host, ref, update } = render({ onError });
  ref.current!.seek(0.7);
  host.onReady();
  expect(ref.current!.progress).toBe(0.7);
  update({ source: "bad" });
  const next = fakeViews.at(-1) as unknown as Host;
  next.onFailure("decode failed");
  expect(onError).toHaveBeenCalledWith("decode failed");
  ref.current!.play();
  expect(next.play).not.toHaveBeenCalled();
});
it("cancels replaced runs and releases the host silently on unmount", () => {
  const onCancel = vi.fn(),
    onComplete = vi.fn(),
    onError = vi.fn();
  const { host, ref, update, unmount } = render({ onCancel, onComplete, onError, autoplay: true });
  host.onReady();
  update({ source: "{}" });
  expect(onCancel).toHaveBeenCalledTimes(1);
  host.onFinish(1);
  host.onFailure("old");
  const next = fakeViews.at(-1) as unknown as Host;
  next.onReady();
  unmount();
  next.onFinish(1);
  expect(next.pause).toHaveBeenCalled();
  expect(ref.current).toBeNull();
  expect(onCancel).toHaveBeenCalledTimes(1);
  expect(onComplete).not.toHaveBeenCalled();
  expect(onError).not.toHaveBeenCalled();
});

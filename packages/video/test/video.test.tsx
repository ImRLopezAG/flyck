import { createElement, createRef } from "react";
import { act, create } from "react-test-renderer";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { fakeHybridClasses } from "./stubs/nitro-core";
import { fakeViews } from "./stubs/nitro-ui-renderer";
import { Video, resolveVideoSource, type VideoRef } from "../src/index";

class FakeVideoView {
  calls: unknown[][] = [];
  currentTime = 12.5;
  duration = 60;
  /** Settles the latest seek; until then it is pending, as a seek before the video is ready is. */
  settleSeek: () => void = () => {};
  play() {
    this.calls.push(["play"]);
  }
  pause() {
    this.calls.push(["pause"]);
  }
  seek(seconds: number) {
    this.calls.push(["seek", seconds]);
    return new Promise<void>((resolve) => {
      this.settleSeek = resolve;
    });
  }
}

afterEach(() => {
  delete fakeHybridClasses["flyck_video.FlyckVideoView"];
});

function render(props: Parameters<typeof Video>[0], ref = createRef<VideoRef>()) {
  fakeHybridClasses["flyck_video.FlyckVideoView"] = FakeVideoView;
  let renderer!: ReturnType<typeof create>;
  act(() => {
    renderer = create(createElement(Video, { ...props, ref }));
  });
  return { renderer, ref, host: () => renderer.root.findByType("FlyckVideo" as never) };
}

describe("Video", () => {
  it("passes the source, headers and options to the native view with defaults", () => {
    const { host } = render({ source: { uri: "https://example.com/a.mp4", headers: { authorization: "x" } } });
    expect(host().props).toMatchObject({
      source: "https://example.com/a.mp4",
      headers: { authorization: "x" },
      controls: false,
      pictureInPicture: false,
      autoplay: false,
      loop: false,
      muted: false,
      contentFit: "contain",
    });
  });

  it("unloads for a null source", () => {
    const { host } = render({ source: null });
    expect(host().props.source).toBe("");
  });

  it("keeps the same native callbacks across renders and calls the latest props", () => {
    const seen: string[] = [];
    const { renderer, host } = render({
      source: "https://example.com/a.mp4",
      onStatus: (e) => seen.push(`a:${e.status}`),
    });
    const first = host().props.onStatus;
    act(() => {
      renderer.update(
        createElement(Video, { source: "https://example.com/a.mp4", onStatus: (e) => seen.push(`b:${e.status}`) }),
      );
    });
    expect(host().props.onStatus).toBe(first);
    host().props.onStatus("ready", 60, "");
    expect(seen).toEqual(["b:ready"]);
  });

  it("shapes status, progress and end events", () => {
    const events: unknown[] = [];
    const { host } = render({
      source: "https://example.com/a.mp4",
      onStatus: (e) => events.push(e),
      onProgress: (e) => events.push(e),
      onEnd: () => events.push("end"),
    });
    host().props.onStatus("playing", 60, "");
    host().props.onStatus("error", 0, "boom");
    host().props.onProgress(1.5, 60);
    host().props.onEnd();
    expect(events).toEqual([
      { status: "playing", duration: 60 },
      { status: "error", duration: 0, error: "boom" },
      { currentTime: 1.5, duration: 60 },
      "end",
    ]);
  });

  it("sets the props on the native view", () => {
    render({
      source: { uri: "https://example.com/a.mp4", headers: { authorization: "x" } },
      controls: true,
      autoplay: true,
      loop: true,
      muted: true,
      contentFit: "cover",
    });
    expect(fakeViews.at(-1)).toMatchObject({
      source: "https://example.com/a.mp4",
      headers: { authorization: "x" },
      controls: true,
      autoplay: true,
      loop: true,
      muted: true,
      contentFit: "cover",
    });
  });

  it("drives the native view from the ref, playing a replay only once its seek is done", async () => {
    const { ref } = render({ source: "https://example.com/a.mp4" });
    const native = fakeViews.at(-1) as unknown as FakeVideoView;
    ref.current!.play();
    ref.current!.pause();
    const seeking = ref.current!.seek(30);
    native.settleSeek();
    await seeking;
    const replaying = ref.current!.replay();
    await Promise.resolve();
    expect(native.calls.at(-1)).toEqual(["seek", 0]);
    native.settleSeek();
    await replaying;
    expect(native.calls).toEqual([["play"], ["pause"], ["seek", 30], ["seek", 0], ["play"]]);
    expect(ref.current!.currentTime).toBe(12.5);
    expect(ref.current!.duration).toBe(60);
  });

  it("rejects a negative or non-finite seek", async () => {
    const { ref } = render({ source: "https://example.com/a.mp4" });
    await expect(ref.current!.seek(-1)).rejects.toThrow(RangeError);
    await expect(ref.current!.seek(Number.NaN)).rejects.toThrow(RangeError);
  });

  it("rejects an unknown contentFit and a source that is not a URL", () => {
    expect(() => render({ source: "https://example.com/a.mp4", contentFit: "stretch" as never })).toThrow(RangeError);
    expect(() => resolveVideoSource("/data/a.mp4")).toThrow(TypeError);
    expect(resolveVideoSource("file:///data/a.mp4")).toEqual({ uri: "file:///data/a.mp4", headers: {} });
  });

  it("names flyck add video when the native view is missing", () => {
    expect(() => {
      act(() => {
        create(createElement(Video, { source: "https://example.com/a.mp4", ref: createRef<VideoRef>() }));
      });
    }).toThrow(/bunx flyck add video/);
  });
});

it("leaves playback inline on old hosts and forwards explicit PiP requests on supported hosts", () => {
  const { ref } = render({ source: "file:///movie.mp4", pictureInPicture: true });
  const view = fakeViews.at(-1)!;
  expect(view).toMatchObject({ pictureInPicture: true });
  expect(ref.current!.pictureInPictureSupported).toBe(false);
  expect(ref.current!.enterPictureInPicture()).toBe(false);
  Object.assign(view, { pictureInPictureSupported: true, enterPictureInPicture: () => true });
  expect(ref.current!.pictureInPictureSupported).toBe(true);
  expect(ref.current!.enterPictureInPicture()).toBe(true);
});

it("reports Picture in Picture changes to the latest handler and reads whether it is active", () => {
  const seen: string[] = [];
  const { ref, renderer, host } = render({
    source: "file:///movie.mp4",
    pictureInPicture: true,
    onPictureInPictureChange: (active) => seen.push(`a:${active}`),
  });
  const view = fakeViews.at(-1)!;
  const first = host().props.onPictureInPicture;
  expect(ref.current!.pictureInPictureActive).toBe(false);
  act(() => {
    renderer.update(
      createElement(Video, {
        source: "file:///movie.mp4",
        pictureInPicture: true,
        onPictureInPictureChange: (active) => seen.push(`b:${active}`),
        ref,
      }),
    );
  });
  expect(host().props.onPictureInPicture).toBe(first);
  Object.assign(view, { pictureInPictureActive: true });
  host().props.onPictureInPicture(true);
  expect(ref.current!.pictureInPictureActive).toBe(true);
  host().props.onPictureInPicture(false);
  expect(seen).toEqual(["b:true", "b:false"]);
  expect(view).toMatchObject({ onPictureInPicture: first });
});

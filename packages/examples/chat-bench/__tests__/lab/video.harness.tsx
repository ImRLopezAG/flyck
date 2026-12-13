import "@flyck/ui/register";
import { createRef } from "react";
import { cleanup, describe, expect, it, render, waitFor } from "nitro-ui-harness";
import { Video, type VideoProgressEvent, type VideoRef, type VideoStatusEvent } from "@flyck/video";

// @flyck/video on the device, playing scripts/fixtures/clip.mp4 (4 s, 320x240) from
// scripts/video-server.ts on 127.0.0.1:8127. Playback runs muted in a small view.

const SERVER = "http://127.0.0.1:8127";
const CLIP = `${SERVER}/clip.mp4`;
const SLOW = 30_000;

async function mount(props: Partial<Parameters<typeof Video>[0]> = {}) {
  const ref = createRef<VideoRef>();
  const statuses: VideoStatusEvent[] = [];
  const progress: VideoProgressEvent[] = [];
  const ends: number[] = [];
  const element = (next: Partial<Parameters<typeof Video>[0]> = props) => (
    <Video
      ref={ref}
      source={CLIP}
      muted
      layout={{ width: 160, height: 120 }}
      onStatus={(event) => statuses.push(event)}
      onProgress={(event) => progress.push(event)}
      onEnd={() => ends.push(Date.now())}
      {...next}
    />
  );
  const screen = await render(element());
  const ready = () =>
    waitFor(() => expect(statuses.some((event) => event.status === "ready")).toBe(true), { timeout: 15_000 });
  return {
    ref,
    statuses,
    progress,
    ends,
    ready,
    rerender: (next: typeof props) => screen.rerender(element(next)),
    screen,
  };
}

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(() => resolve(), ms));

describe("@flyck/video", () => {
  it(
    "loads the clip and reports its duration",
    async () => {
      const { ref, statuses, ready } = await mount();
      await ready();
      expect(statuses[0]!.status).toBe("loading");
      const readyEvent = statuses.find((event) => event.status === "ready")!;
      expect(Math.abs(readyEvent.duration - 4)).toBeLessThan(0.1);
      expect(Math.abs(ref.current!.duration - 4)).toBeLessThan(0.1);
      await cleanup();
    },
    SLOW,
  );

  it(
    "plays, moving the time forward, and pauses, holding it",
    async () => {
      const { ref, statuses, progress, ready } = await mount();
      await ready();
      ref.current!.play();
      await waitFor(() => expect(statuses.at(-1)!.status).toBe("playing"), { timeout: 5000 });
      await waitFor(() => expect(ref.current!.currentTime).toBeGreaterThan(0.5), { timeout: 5000 });
      expect(progress.length).toBeGreaterThan(0);
      ref.current!.pause();
      await waitFor(() => expect(statuses.at(-1)!.status).toBe("paused"), { timeout: 5000 });
      const held = ref.current!.currentTime;
      await pause(500);
      expect(Math.abs(ref.current!.currentTime - held)).toBeLessThan(0.05);
      await cleanup();
    },
    SLOW,
  );

  it(
    "seeks to a time and reports it",
    async () => {
      const { ref, progress, ready } = await mount();
      await ready();
      await ref.current!.seek(2);
      expect(Math.abs(ref.current!.currentTime - 2)).toBeLessThan(0.25);
      await waitFor(() => expect(Math.abs(progress.at(-1)!.currentTime - 2)).toBeLessThan(0.25), { timeout: 2000 });
      await cleanup();
    },
    SLOW,
  );

  it(
    "applies the newest seek made before the video is ready, settling the one it replaced",
    async () => {
      const { ref, statuses, ready } = await mount({ source: `${SERVER}/slow.mp4` });
      // The server holds each response, so the video is still loading here.
      expect(statuses.some((event) => event.status === "ready")).toBe(false);
      const first = ref.current!.seek(1);
      const second = ref.current!.seek(3);
      await first;
      await ready();
      await second;
      expect(Math.abs(ref.current!.currentTime - 3)).toBeLessThan(0.25);
      await cleanup();
    },
    SLOW,
  );

  it(
    "clamps a seek past the end to the duration",
    async () => {
      const { ref, ready } = await mount();
      await ready();
      await ref.current!.seek(60);
      expect(Math.abs(ref.current!.currentTime - 4)).toBeLessThan(0.25);
      await cleanup();
    },
    SLOW,
  );

  it(
    "sends the source's headers",
    async () => {
      const allowed = await mount({ source: { uri: `${SERVER}/private.mp4`, headers: { "x-flyck-test": "yes" } } });
      await allowed.ready();
      await cleanup();
      const denied = await mount({ source: `${SERVER}/private.mp4` });
      await waitFor(() => expect(denied.statuses.at(-1)!.status).toBe("error"), { timeout: 15_000 });
      await cleanup();
    },
    SLOW,
  );

  it(
    "reports idle when the source is cleared, and loads again when it is set",
    async () => {
      const { ref, statuses, ready, rerender } = await mount();
      await ready();
      await rerender({ source: null });
      await waitFor(() => expect(statuses.at(-1)!.status).toBe("idle"), { timeout: 5000 });
      expect(ref.current!.duration).toBe(0);
      await expect(ref.current!.seek(1)).rejects.toThrow();
      await rerender({ source: CLIP });
      await waitFor(() => expect(statuses.at(-1)!.status).toBe("ready"), { timeout: 15_000 });
      await cleanup();
    },
    SLOW,
  );

  it(
    "stops playing when the view is removed",
    async () => {
      const { ref, progress, ready, screen } = await mount();
      await ready();
      ref.current!.play();
      await waitFor(() => expect(progress.length).toBeGreaterThan(1), { timeout: 5000 });
      await screen.unmount();
      await pause(100);
      const after = progress.length;
      await pause(800);
      expect(progress.length).toBe(after);
    },
    SLOW,
  );

  it(
    "reaches the end, reporting ended and onEnd, and replays",
    async () => {
      const { ref, statuses, ends, ready } = await mount();
      await ready();
      await ref.current!.seek(3);
      ref.current!.play();
      await waitFor(() => expect(ends.length).toBe(1), { timeout: 5000 });
      expect(statuses.at(-1)!.status).toBe("ended");
      await ref.current!.replay();
      await waitFor(() => expect(statuses.at(-1)!.status).toBe("playing"), { timeout: 5000 });
      expect(ref.current!.currentTime).toBeLessThan(2);
      await cleanup();
    },
    SLOW,
  );

  it(
    "autoplays and loops",
    async () => {
      const { statuses, ends } = await mount({ autoplay: true, loop: true });
      await waitFor(() => expect(statuses.some((event) => event.status === "playing")).toBe(true), { timeout: 15_000 });
      await waitFor(() => expect(ends.length).toBeGreaterThanOrEqual(1), { timeout: 10_000 });
      // Looping starts again instead of stopping at the end.
      await waitFor(() => expect(statuses.at(-1)!.status).toBe("playing"), { timeout: 5000 });
      expect(statuses.some((event) => event.status === "ended")).toBe(false);
      await cleanup();
    },
    SLOW,
  );

  it(
    "shows the system controls when asked",
    async () => {
      const { ref, statuses, ready } = await mount({ controls: true, contentFit: "cover" });
      await ready();
      ref.current!.play();
      await waitFor(() => expect(statuses.at(-1)!.status).toBe("playing"), { timeout: 5000 });
      ref.current!.pause();
      await waitFor(() => expect(statuses.at(-1)!.status).toBe("paused"), { timeout: 5000 });
      await cleanup();
    },
    SLOW,
  );

  it(
    "reports an error for a missing video",
    async () => {
      const { ref, statuses } = await mount({ source: `${SERVER}/missing.mp4` });
      await waitFor(() => expect(statuses.at(-1)!.status).toBe("error"), { timeout: 15_000 });
      expect(statuses.at(-1)!.error).toBeTruthy();
      // A seek has nothing to wait for, and play() tries the source again.
      await expect(ref.current!.seek(1)).rejects.toThrow();
      const errors = statuses.filter((event) => event.status === "error").length;
      ref.current!.play();
      await waitFor(() => expect(statuses.filter((event) => event.status === "error").length).toBe(errors + 1), {
        timeout: 15_000,
      });
      expect(
        statuses.some(
          (event, index) => index > 0 && event.status === "loading" && statuses[index - 1]!.status === "error",
        ),
      ).toBe(true);
      await cleanup();
    },
    SLOW,
  );
});

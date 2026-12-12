import "@flyck/ui/register";
import { createRef } from "react";
import { cleanup, describe, expect, it, render, waitFor } from "nitro-ui-harness";
import { Video, type VideoProgressEvent, type VideoRef, type VideoStatusEvent } from "@flyck/video";

// @flyck/video on the device, playing scripts/fixtures/clip.mp4 (4 s, 320x240) from
// scripts/video-server.ts on 127.0.0.1:8127. Playback runs muted in a small view.

const CLIP = "http://127.0.0.1:8127/clip.mp4";
const SLOW = 30_000;

async function mount(props: Partial<Parameters<typeof Video>[0]> = {}) {
  const ref = createRef<VideoRef>();
  const statuses: VideoStatusEvent[] = [];
  const progress: VideoProgressEvent[] = [];
  const ends: number[] = [];
  await render(
    <Video
      ref={ref}
      source={CLIP}
      muted
      layout={{ width: 160, height: 120 }}
      onStatus={(event) => statuses.push(event)}
      onProgress={(event) => progress.push(event)}
      onEnd={() => ends.push(Date.now())}
      {...props}
    />,
  );
  const ready = () =>
    waitFor(() => expect(statuses.some((event) => event.status === "ready")).toBe(true), { timeout: 15_000 });
  return { ref, statuses, progress, ends, ready };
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
      cleanup();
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
      cleanup();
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
      cleanup();
    },
    SLOW,
  );

  it(
    "applies a seek made before the video is ready",
    async () => {
      const { ref, ready } = await mount();
      const seeked = ref.current!.seek(3);
      await ready();
      await seeked;
      expect(Math.abs(ref.current!.currentTime - 3)).toBeLessThan(0.25);
      cleanup();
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
      cleanup();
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
      cleanup();
    },
    SLOW,
  );

  it(
    "shows the system controls when asked",
    async () => {
      const { ready } = await mount({ controls: true, contentFit: "cover" });
      await ready();
      cleanup();
    },
    SLOW,
  );

  it(
    "reports an error for a missing video",
    async () => {
      const { statuses } = await mount({ source: "http://127.0.0.1:8127/missing.mp4" });
      await waitFor(() => expect(statuses.at(-1)!.status).toBe("error"), { timeout: 15_000 });
      expect(statuses.at(-1)!.error).toBeTruthy();
      cleanup();
    },
    SLOW,
  );
});

import "./app";
import { describe, expect, it, waitFor } from "nitro-ui-harness";
import { createVoicePlayer, createVoiceRecorder, type VoiceRecording } from "@flyck/device/audio";
import { chatFor, sendVoiceNote } from "../src/app/_tabs/chats/modules/helpers/conversation";
import type { MessageRow } from "../src/app/_tabs/chats/modules/helpers/engine";
import { latency } from "../src/app/_tabs/chats/modules/helpers/mock-server";
import { storedMessages } from "../src/lib/persist";

// Voice messages on the device: the native recorder writes an AAC file while JavaScript polls its
// levels, the player opens it and seeks, and a sent one is shown, stored with its waveform and
// sent through the outbox. The simulator's microphone may hear silence; the flow and the file
// are what is checked. The microphone permission is granted before the run (README, "Tests").

latency.ms = 40;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const voiceRow = (chatId: string, path: string) => {
  const source = chatFor(chatId).source;
  for (let index = source.itemCount - 1; index >= 0; index--) {
    const row = source.getItem(index).data as MessageRow;
    if (row.kind === "voice" && row.mediaPath === path) return row;
  }
  return undefined;
};

async function recordFor(ms: number, events: string[] = []): Promise<VoiceRecording> {
  const recorder = createVoiceRecorder({
    waveformBars: 32,
    onStart: () => events.push("start"),
    onLevel: () => {
      if (events.at(-1) !== "level") events.push("level");
    },
    onPause: () => events.push("pause"),
    onResume: () => events.push("resume"),
    onStop: () => events.push("stop"),
  });
  await recorder.start();
  expect(recorder.getSnapshot().state).toBe("recording");
  await sleep(ms / 2);
  recorder.pause();
  const pausedAt = recorder.getSnapshot().durationMs;
  await sleep(300);
  // Paused time is not recorded.
  expect(recorder.getSnapshot().durationMs).toBe(pausedAt);
  recorder.resume();
  await sleep(ms / 2);
  const recording = await recorder.stop();
  expect(recording).toBeDefined();
  return recording!;
}

describe("voice messages", () => {
  it("records an m4a file with levels, pausing and resuming", async () => {
    const events: string[] = [];
    const recording = await recordFor(1600, events);
    expect(recording.uri.startsWith("file://")).toBe(true);
    expect(recording.uri.endsWith(".m4a")).toBe(true);
    expect(recording.mimeType).toBe("audio/mp4");
    expect(recording.size).toBeGreaterThan(0);
    expect(recording.durationMs).toBeGreaterThan(1000);
    expect(recording.waveform).toHaveLength(32);
    expect(events).toEqual(["start", "level", "pause", "resume", "level", "stop"]);
  }, 20_000);

  it("plays the file back with progress and seeking", async () => {
    const recording = await recordFor(1600);
    const progress: number[] = [];
    let ended = false;
    const player = createVoicePlayer(recording.uri, {
      onPlaybackProgress: (ms) => progress.push(ms),
      onEnd: () => (ended = true),
    });
    await player.load();
    expect(player.getSnapshot().durationMs).toBeGreaterThan(1000);
    await player.play();
    await waitFor(() => expect(player.getSnapshot().positionMs).toBeGreaterThan(200), { timeout: 3000 });
    await player.seekToFraction(0.9);
    expect(player.getSnapshot().progress).toBeGreaterThan(0.85);
    await waitFor(() => expect(ended).toBe(true), { timeout: 4000 });
    expect(player.getSnapshot().state).toBe("ended");
    expect(progress.length).toBeGreaterThan(2);
    player.dispose();
  }, 20_000);

  it("cancels a recording and vetoes a send without keeping a file", async () => {
    const cancels: string[] = [];
    const recorder = createVoiceRecorder({ onCancel: (reason) => cancels.push(reason), onBeforeSend: () => false });
    await recorder.start();
    await sleep(700);
    recorder.cancel();
    await recorder.start();
    await sleep(700);
    expect(await recorder.send()).toBeUndefined();
    expect(cancels).toEqual(["user", "vetoed"]);
    expect(recorder.getSnapshot().state).toBe("idle");
  }, 20_000);

  it("sends a voice message: shown at once, stored with its waveform, then sent", async () => {
    const recording = await recordFor(1200);
    sendVoiceNote(chatFor("book-club"), "book-club", recording);
    await waitFor(() => expect(voiceRow("book-club", recording.uri)).toBeDefined(), { timeout: 3000 });
    expect(voiceRow("book-club", recording.uri)?.waveform).toHaveLength(32);
    await waitFor(() => expect(voiceRow("book-club", recording.uri)?.status).toMatch(/sent|read/), {
      timeout: 6000,
    });
    const stored = (await storedMessages("book-club")).find((message) => message.mediaUri === recording.uri);
    expect(stored).toMatchObject({ kind: "voice" });
    expect(stored?.durationMs).toBeGreaterThan(900);
    expect(stored?.waveform).toHaveLength(32);
  }, 20_000);
});

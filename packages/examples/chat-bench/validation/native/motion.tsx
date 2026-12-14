import "@flyck/telemetry";
import { expect, it, render, waitFor } from "nitro-ui-harness";
import { View } from "nitro-ui-renderer";
import { useLayoutEffect, useSyncExternalStore } from "react";
import { auditIssues, observePerf, useAccessibility, type PerfSample } from "flyck/kit";
import { Motion, motionPresets } from "flyck/motion";
import { parseInline } from "../../src/experiences/chat/markdown";
import { RichText } from "../../src/experiences/chat/native";
import { ChatSession } from "../../src/experiences/chat/session";
import { Button } from "./button";
import { Switch } from "./switch";

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const host = "http://127.0.0.1:9878";
const chunks = Array.from({ length: 120 }, (_, i) => `**Flyck** ${i} `);

it("interrupts the Studio reply and toggles the registry switch under load", async () => {
  const mode = await (await fetch(host + "/mode")).text();
  expect(["standard", "reduced"].includes(mode)).toBe(true);
  const reduced = mode === "reduced";
  let tapped = false;
  let started = false;
  let exits = 0;
  let updates = 0;
  const chat = new ChatSession(async function* () {
    for (const chunk of chunks) {
      await sleep(35);
      yield chunk;
    }
  });

  function Scene({ present, checked }: { present: boolean; checked: boolean }) {
    const { reduceMotion, screenReader } = useAccessibility();
    const snapshot = useSyncExternalStore(chat.subscribe, chat.getSnapshot);
    const text = snapshot.messages.at(-1)?.text || "Studio";
    useLayoutEffect(() => {
      if (snapshot.status === "streaming") updates++;
    }, [text, snapshot.status]);
    expect(reduceMotion).toBe(reduced);
    if (screenReader && !started) console.log("Screen reader active");
    return (
      <View layout={{ flex: 1, paddingTop: 110, paddingHorizontal: 32 }} style={{ background: 0xffffffff }}>
        <Switch
          accessibilityLabel="Stream replies"
          checked={checked}
          onCheckedChange={(next) => {
            tapped = next;
          }}
        />
        <Button
          hitSize={48}
          onPress={() => {
            started = true;
          }}
        >
          Start stream
        </Button>
        <Motion.View {...motionPresets.reveal} present={present} onExitComplete={() => exits++}>
          <RichText
            runs={parseInline(text.slice(-200))}
            wrap={260}
            fontSize={16}
            color={0x101010ff}
            linkColor={0x0000ffff}
            codeBackground={0xeeeeeeff}
          />
        </Motion.View>
      </View>
    );
  }

  const scene = (present: boolean, checked: boolean) => <Scene present={present} checked={checked} />;
  const app = await render(scene(true, false));
  await sleep(600);
  expect(auditIssues()).toEqual([]);
  expect((await fetch(host + "/off")).ok).toBe(true);
  await waitFor(() => expect(tapped).toBe(true), { timeout: 30000 });
  await app.rerender(scene(false, true));
  await sleep(40);
  expect(exits).toBe(reduced ? 1 : 0);
  await app.rerender(scene(true, false));
  await sleep(400);
  expect(exits).toBe(reduced ? 1 : 0);
  await app.rerender(scene(true, true));
  await sleep(500);
  expect((await fetch(host + "/on")).ok).toBe(true);

  await waitFor(() => expect(started).toBe(true), { timeout: 30000 });
  const runs = [];
  for (let run = 0; run < 3; run++) {
    const frames: Extract<PerfSample, { kind: "frames" }>[] = [];
    const stop = observePerf((sample) => {
      if (sample.kind === "frames") frames.push(sample);
    });

    try {
      updates = 0;
      const reply = chat.send("Start");
      for (let i = 0; i < 16; i++) {
        await sleep(200);
        await app.rerender(scene(true, i % 2 === 1));
      }
      await reply;
      expect(chat.getSnapshot().messages.at(-1)?.text).toBe(chunks.join(""));
      // Allow batched commits while requiring sustained visible changes.
      expect(updates).toBeGreaterThanOrEqual(chunks.length / 2);
      expect(frames.length).toBeGreaterThanOrEqual(3);
      runs.push(frames);
    } finally {
      stop();
    }
  }
  chat.dispose();
  expect(auditIssues()).toEqual([]);
  expect((await fetch(host + "/runs", { method: "POST", body: JSON.stringify(runs) })).ok).toBe(true);
}, 105000);

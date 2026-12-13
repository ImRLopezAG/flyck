import "./app";
import { describe, expect, it, waitFor } from "nitro-ui-harness";
import { renderRouter } from "@flyck/testing";
import { routeTree } from "../src/routeTree.gen";
import { CONTACT, resetChat } from "../src/app/_tabs/chats/modules/helpers/conversation";
import { bindStats, resetBindStats } from "../src/app/_tabs/chats/$chatId/modules/helpers/bind-stats";

// Bind cost on device (debug build): jumps through two pages of history a screen at a time, so
// every step binds a screenful of fresh rows, then reports per-type timings.

const frames = (count = 2) =>
  new Promise<void>((resolve) => {
    const step = (left: number) => (left === 0 ? resolve() : requestAnimationFrame(() => step(left - 1)));
    step(count);
  });

describe("chat-bench bind cost", () => {
  it("binds rows within budget", async () => {
    const chat = resetChat();
    chat.autoIncoming = false;
    chat.autoPaging = false;
    const app = await renderRouter({
      routeTree,
      initialUrl: `/chats/${CONTACT.id}`,
      linking: { prefixes: ["chatbench://"] },
    });
    await app.settle();
    await waitFor(() => expect(chat.isAtBottom()).toBe(true), { timeout: 5000 });
    chat.loadPage("older");
    await frames(4);
    resetBindStats();
    for (let index = chat.source.itemCount - 1; index >= 0; index -= 10) {
      const item = chat.source.getItem(index);
      chat.anchorTo({ type: item.type, key: item.key, alignment: 0 });
      await frames();
    }
    const stats = bindStats();
    console.log(`BIND_STATS ${JSON.stringify(stats)}`);
    expect(stats.text?.count ?? 0).toBeGreaterThan(100);
    // Even in Debug, the 95th percentile for a text row must fit one 60 Hz frame.
    expect(stats.text!.p95).toBeLessThan(1000 / 60);
    // Forty-odd jumps a few frames apart: more than the default 5 s on the Android emulator.
  }, 20_000);
});

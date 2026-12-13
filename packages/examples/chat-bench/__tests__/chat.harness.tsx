import "./app";
import { describe, expect, it, waitFor } from "nitro-ui-harness";
import { isNotFound } from "flyck";
import { Platform } from "nitro-ui-core";
import { simulateListTouch } from "@flyck/ui";
import { renderRouter } from "@flyck/testing";
import { routeTree } from "../src/routeTree.gen";
import { CONTACT, resetChat, textMetrics } from "../src/app/_tabs/chats/modules/helpers/conversation";
import { FONT_SIZE } from "../src/app/_tabs/chats/modules/helpers/metrics";
import type { RichRun } from "../src/app/_tabs/chats/modules/helpers/rich-text";
import type { ChatController } from "../src/app/_tabs/chats/modules/helpers/controller";
import type { MessageRow } from "../src/app/_tabs/chats/modules/helpers/engine";

// The benchmark conversation on device: launch, arrivals, paging and the reader's position.

const frames = (count = 3) =>
  new Promise<void>((resolve) => {
    const step = (left: number) => (left === 0 ? resolve() : requestAnimationFrame(() => step(left - 1)));
    step(count);
  });

async function open(): Promise<{ chat: ChatController; app: Awaited<ReturnType<typeof renderRouter>> }> {
  // A fresh window, with arrivals and paging driven by the test.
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
  return { chat, app };
}

/** The first message row of the window, a page or so above what the reader sees at launch. */
function messageNearTop(chat: ChatController, from = 3) {
  const source = chat.source;
  for (let index = from; index < source.itemCount; index++) {
    const item = source.getItem(index);
    if (item.type !== "day") return { type: item.type, key: item.key, id: (item.data as MessageRow).id };
  }
  throw new Error("The window has no message rows.");
}

describe("chat-bench", () => {
  it("opens on the newest messages, at the bottom, with only the newest window prepared", async () => {
    const { chat, app } = await open();
    expect(app.router.state.location.pathname).toBe(`/chats/${CONTACT.id}`);
    expect(chat.engine.size).toBeGreaterThan(150);
    expect(chat.engine.size).toBeLessThan(300);
    // The conversation has 10,000 messages; launch prepares a window, not the history.
    expect(chat.engine.preparedHistory).toBeLessThan(300);
    // Pinned: only the list's bottom padding (8pt) between the newest message and the composer.
    await waitFor(
      () => {
        const row = chat.rowFrame(chat.engine.lastMessageItem.key)!;
        const box = chat.listFrame()!;
        expect(Math.abs(box.y + box.height - 8 - (row.y + row.height))).toBeLessThan(1.5);
      },
      { timeout: 3000 },
    );
  });

  it("appends an incoming message and stays anchored at the bottom", async () => {
    const { chat } = await open();
    const before = chat.source.itemCount;
    const previous = chat.engine.lastMessageItem.key;
    chat.receive();
    expect(chat.engine.lastMessageItem.key).not.toBe(previous);
    await waitFor(() => expect(chat.rowFrame(chat.engine.lastMessageItem.key)).toBeDefined(), { timeout: 3000 });
    await waitFor(() => expect(chat.isAtBottom()).toBe(true), { timeout: 3000 });
    expect(chat.source.itemCount).toBeGreaterThanOrEqual(before + 1);
    // Ten more, each laid out before the next, as one a second would bring them.
    for (let i = 0; i < 10; i++) {
      chat.receive();
      await waitFor(() => expect(chat.rowFrame(chat.engine.lastMessageItem.key)).toBeDefined(), { timeout: 3000 });
      await waitFor(() => expect(chat.isAtBottom()).toBe(true), { timeout: 3000 });
    }
    // Eleven arrivals, each waited out: more than the default 5 s on the Android emulator.
  }, 20_000);

  it("loads an older page while reading near the top without moving the visible row", async () => {
    const { chat } = await open();
    const row = messageNearTop(chat);
    chat.anchorTo({ type: row.type, key: row.key, alignment: 0 });
    await waitFor(() => expect(chat.rowFrame(row.key)).toBeDefined(), { timeout: 3000 });
    await frames();
    // The reader holds the list, not an anchor.
    chat.anchorTo(undefined);
    await frames();
    const before = chat.rowFrame(row.key)!.y;
    const size = chat.source.itemCount;

    chat.loadPage("older");
    await frames(4);
    expect(chat.source.itemCount).toBeGreaterThan(size + 250);
    expect(chat.rowFrame(row.key)!.y).toBeCloseTo(before, 0);
  });

  it("leaves a reader up in the history where they are when a message arrives", async () => {
    const { chat } = await open();
    const row = messageNearTop(chat, 40);
    chat.anchorTo({ type: row.type, key: row.key, alignment: 0 });
    await waitFor(() => expect(chat.rowFrame(row.key)).toBeDefined(), { timeout: 3000 });
    await frames();
    chat.anchorTo(undefined);
    await frames();
    const before = chat.rowFrame(row.key)!.y;
    chat.receive();
    await frames();
    expect(chat.isAtBottom()).toBe(false);
    expect(chat.rowFrame(row.key)!.y).toBeCloseTo(before, 0);
  });

  it("does not snap the list back while a finger is on it when a message arrives", async () => {
    const { chat } = await open();
    const last = chat.engine.lastMessageItem.key;
    await frames();
    const before = chat.rowFrame(last)!.y;
    simulateListTouch(true);
    try {
      // At the bottom, the arrival asks the list to follow; the finger wins.
      chat.receive();
      await frames(4);
      expect(chat.rowFrame(last)!.y).toBeCloseTo(before, 0);
    } finally {
      simulateListTouch(false);
    }
  });

  it("stops the follow slide where it is when a finger lands on the list", async () => {
    const { chat } = await open();
    await frames();
    const row = chat.engine.lastMessageItem.key;
    // Catch the rows mid-slide: on Android the list follows an arrival by sliding them up by the
    // arrival's height. A frame can miss the whole slide on a loaded device, so try a few arrivals.
    // iOS follows in one jump, with no slide to catch: there the finger lands after it.
    const slides = Platform.OS === "android";
    let landed: number | undefined;
    for (let attempt = 0; attempt < 3 && landed === undefined; attempt++) {
      const start = chat.rowFrame(row)!.y;
      const count = chat.source.itemCount;
      chat.receive();
      let travel = 0;
      for (let index = count; index < chat.source.itemCount; index++) travel += chat.source.getItem(index).height!;
      for (let frame = 0; frame < 120; frame++) {
        await frames(1);
        const y = chat.rowFrame(row)!.y;
        if (y >= start - 0.5) continue;
        if (y > start - travel + 0.5 || !slides) landed = y;
        break;
      }
      if (landed === undefined) await waitFor(() => expect(chat.isAtBottom()).toBe(true), { timeout: 3000 });
    }
    expect(landed).toBeDefined();
    simulateListTouch(true);
    try {
      // The finger holds the content: the touched row stays where it was when the finger landed.
      for (let frame = 0; frame < 24; frame++) {
        await frames(1);
        expect(chat.rowFrame(row)!.y).toBeCloseTo(landed!, 0);
      }
    } finally {
      simulateListTouch(false);
    }
  });

  it("opens the contact sheet from the header's route, and an unknown chat is not found", async () => {
    const { app } = await open();
    await app.router.navigate({ to: "/contact/$chatId", params: { chatId: CONTACT.id } });
    await app.settle();
    expect(app.router.state.location.pathname).toBe(`/contact/${CONTACT.id}`);
    app.expectInSync();

    const missing = await renderRouter({ routeTree, initialUrl: "/chats/nobody" });
    await missing.settle();
    const matches = missing.router.state.matches as { status: string; error?: unknown; globalNotFound?: boolean }[];
    expect(
      matches.some((match) => match.status === "notFound" || match.globalNotFound === true || isNotFound(match.error)),
    ).toBe(true);
  });

  it("measures rich text with the native text system", async () => {
    const metrics = textMetrics();
    const run = (text: string, style: Partial<RichRun> = {}): RichRun => ({
      text,
      bold: false,
      italic: false,
      strike: false,
      code: false,
      link: "",
      ...style,
    });
    const [plain, bold, code, wrapped] = metrics.richSizes(
      [
        [run("Hello there")],
        [run("Hello there", { bold: true })],
        [run("Hello "), run("there", { code: true })],
        [run("word ".repeat(40))],
      ],
      FONT_SIZE,
      240,
    );
    // Plain runs measure as a plain Text does.
    expect(Math.abs(plain!.height - metrics.heights(["Hello there"], FONT_SIZE, 240)[0]!)).toBeLessThan(0.5);
    expect(bold!.width).toBeGreaterThan(plain!.width);
    // The code chip is padded with thin spaces either side.
    expect(code!.width).not.toBe(plain!.width);
    expect(wrapped!.width).toBeLessThanOrEqual(240);
    expect(wrapped!.height).toBeGreaterThan(3 * plain!.height);
  });

  it("lays a formatted message out at exactly its measured height", async () => {
    const { chat } = await open();
    const source = chat.source;
    let found: { key: string; height: number; row: MessageRow } | undefined;
    for (let index = source.itemCount - 1; index >= 0 && found === undefined; index--) {
      const item = source.getItem(index);
      const row = item.data as MessageRow;
      if (item.type === "text" && row.rich !== undefined) found = { key: item.key, height: item.height!, row };
    }
    expect(found).toBeDefined();
    expect(found!.row.richWidth).toBeGreaterThan(0);
    chat.anchorTo({ type: "text", key: found!.key, alignment: 0.5 });
    await waitFor(() => expect(chat.rowFrame(found!.key)).toBeDefined(), { timeout: 3000 });
    await frames();
    expect(Math.abs(chat.rowFrame(found!.key)!.height - found!.height)).toBeLessThan(0.5);
  });
});

/// <reference types="bun" />
import { describe, expect, it, mock } from "bun:test";

// The outbox without its native parts: the database and @flyck/db's queue, which need the phone.
const enqueued: unknown[] = [];
const outboxHandlers: { sendMessage?: (message: unknown, context: { meta?: unknown }) => Promise<void> } = {};
void mock.module("@flyck/db", () => ({
  createOutbox: (options: { handlers: typeof outboxHandlers }) => {
    Object.assign(outboxHandlers, options.handlers);
    return { enqueue: async (_name: string, value: unknown) => void enqueued.push(value) };
  },
}));
void mock.module("../src/lib/persist", () => ({
  insertMessage: async () => {},
  setMessageStatus: async () => {},
}));

const { sendText } = await import("../src/app/_tabs/chats/modules/store/outbox");
const { latency } = await import("../src/app/_tabs/chats/modules/helpers/mock-server");
const { chatStore, findChat, listTime, minutesSince, resetChats, updateChat, visibleChats } =
  await import("../src/lib/store");

describe("a reply from a notification", () => {
  it("updates the chats list's summary: preview, time and unread", async () => {
    resetChats();
    // The chat from the device report: its last message was the user's "Sounds good, talk Monday".
    const chat = chatStore.state.find((entry) => entry.last.text === "Sounds good, talk Monday")!;
    updateChat(chat.id, { unread: 2 });
    const before = Date.now();
    // The conversation route's notification onAction sends the typed text through the outbox.
    const stored = await sendText(chat.id, "Reply from the shade");
    const summary = findChat(chat.id)!;
    expect(summary.last).toEqual({ author: "me", type: "text", text: "Reply from the shade", ticks: "none" });
    expect(summary.unread).toBe(0);
    expect(summary.mentioned).toBe(false);
    expect(summary.lastAt).toBeGreaterThanOrEqual(before);
    expect(minutesSince(summary)).toBeLessThan(1);
    expect(listTime(minutesSince(summary))).toBe(listTime(0));
    // The newest chat now leads the unpinned chats.
    expect(visibleChats(chatStore.state, "all").find((entry) => !entry.pinned)?.id).toBe(chat.id);
    expect(enqueued).toContainEqual({ id: stored.id, chatId: chat.id, text: "Reply from the shade" });

    // The ticks follow the send's status.
    latency.ms = 0;
    await outboxHandlers.sendMessage!({ id: stored.id, chatId: chat.id, text: "Reply from the shade" }, {});
    expect(findChat(chat.id)!.last.ticks).toBe("sent");
    resetChats();
  });
});

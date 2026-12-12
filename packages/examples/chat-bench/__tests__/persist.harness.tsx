import "./app";
import { describe, expect, it, waitFor } from "nitro-ui-harness";
import { onlineManager } from "@tanstack/query-core";
import database from "../src/lib/database";
import { chatFor, send } from "../src/app/_tabs/chats/modules/helpers/conversation";
import type { MessageRow } from "../src/app/_tabs/chats/modules/helpers/engine";
import { flushWrites, persistedStateLoaded, storedMessages, storageUsage } from "../src/lib/persist";
import { latency } from "../src/app/_tabs/chats/modules/helpers/mock-server";
import { columnText } from "../src/lib/persist-rules";
import { READ_AFTER_MS } from "../src/app/_tabs/chats/modules/store/outbox";
import { setPreference } from "../src/lib/preferences";
import { saveProfile } from "../src/lib/profile";
import { chatStore, updateChat } from "../src/lib/store";

// The local database and the outbox: what the user changes is stored, and sends wait while
// offline, then go out, with the bubble's status following.

latency.ms = 40;

/** The row showing a message whose text starts with `text` (rows add room for the time). */
const rowOf = (chatId: string, text: string) => {
  const source = chatFor(chatId).source;
  for (let index = source.itemCount - 1; index >= 0; index--) {
    const row = source.getItem(index).data as MessageRow;
    if (row.kind !== undefined && row.text?.startsWith(text) === true) return row;
  }
  return undefined;
};

describe("database and outbox", () => {
  it("sends a message: pending, then sent, then read, and stores each status", async () => {
    await persistedStateLoaded;
    setPreference("readReceipts", true);
    const text = `Hello ${Date.now()}`;
    send(chatFor("ilya"), "ilya", text);
    // Shown after the chat's stored messages; pending until the outbox sends it.
    await waitFor(() => expect(rowOf("ilya", text)).toBeDefined());
    expect(["pending", "sent", "read"]).toContain(rowOf("ilya", text)?.status);
    await waitFor(() => expect(rowOf("ilya", text)?.status).toBe("sent"), { timeout: 3000 });
    await waitFor(() => expect(rowOf("ilya", text)?.status).toBe("read"), { timeout: READ_AFTER_MS + 3000 });
    await flushWrites();
    const stored = (await storedMessages("ilya")).find((message) => message.text === text);
    expect(stored?.status).toBe("read");
  }, 15_000);

  it("keeps a send pending while offline and flushes it on reconnect", async () => {
    setPreference("readReceipts", false);
    const text = `Offline ${Date.now()}`;
    onlineManager.setOnline(false);
    try {
      send(chatFor("rafa"), "rafa", text);
      await waitFor(() => expect(rowOf("rafa", text)).toBeDefined());
      await new Promise<void>((resolve) => setTimeout(resolve, 600));
      expect(rowOf("rafa", text)?.status).toBe("pending");
      await flushWrites();
      expect((await storedMessages("rafa")).find((message) => message.text === text)?.status).toBe("pending");
    } finally {
      onlineManager.setOnline(true);
    }
    await waitFor(() => expect(rowOf("rafa", text)?.status).toBe("sent"), { timeout: 8000 });
    setPreference("readReceipts", true);
  }, 15_000);

  it("marks a refused message as failed at once", async () => {
    const text = `/fail ${Date.now()}`;
    send(chatFor("noor"), "noor", text);
    await waitFor(() => expect(rowOf("noor", text)?.status).toBe("failed"), { timeout: 5000 });
  }, 10_000);

  it("stores the chats' flags, the settings and the profile", async () => {
    const chat = chatStore.get().find((entry) => entry.id === "book-club")!;
    updateChat("book-club", { pinned: !chat.pinned, favorite: true });
    setPreference("lessData", true);
    saveProfile({ about: "Saved on device" });
    await flushWrites();
    const db = await database;
    const [state] = await db.query("SELECT pinned, favorite FROM chat_state WHERE chat_id = ?", ["book-club"]);
    expect(state).toEqual({ pinned: chat.pinned ? 0 : 1, favorite: 1 });
    const [preferences] = await db.query("SELECT value FROM kv WHERE key = 'preferences'");
    expect(JSON.parse(columnText(preferences?.value))).toMatchObject({ lessData: true });
    const [profile] = await db.query("SELECT value FROM kv WHERE key = 'profile'");
    expect(JSON.parse(columnText(profile?.value))).toMatchObject({ about: "Saved on device" });
    setPreference("lessData", false);
    updateChat("book-club", { pinned: chat.pinned, favorite: chat.favorite });
    await flushWrites();
  });

  it("reports what the database holds", async () => {
    const usage = await storageUsage();
    expect(usage.bytes).toBeGreaterThan(0);
    expect(usage.messages).toBeGreaterThan(0);
  });
});

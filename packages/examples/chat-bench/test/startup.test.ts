/// <reference types="bun" />
import { expect, it, mock } from "bun:test";

const settings = Promise.withResolvers<Record<string, unknown>[]>();
const chats = Promise.withResolvers<Record<string, unknown>[]>();
const query = mock((sql: string) => (sql.includes("FROM kv") ? settings.promise : chats.promise));
const run = mock(async (_sql: string, ..._params: unknown[]) => {});
void mock.module("../src/lib/database", () => ({ default: Promise.resolve({ query, run }) }));
const secureGet = mock(async (): Promise<string | undefined> => undefined);
void mock.module("@flyck/auth", () => ({
  createAuth: () => ({}),
  secureStore: { get: secureGet, set: async () => {}, delete: async () => {} },
}));

const { localAdapter } = await import("../src/lib/session");
const { getPreferences } = await import("../src/lib/preferences");
const { getProfile } = await import("../src/lib/profile");
const { flushWrites } = await import("../src/lib/persist");
const { findChat, updateChat } = await import("../src/lib/store");

it("starts the secure read immediately, gates the lock on settings and gates sign-in on chat flags", async () => {
  let settled = false;
  const restored = localAdapter.getSession().then((value) => {
    settled = true;
    return value;
  });
  expect(secureGet).toHaveBeenCalledTimes(1);
  await Bun.sleep(0);
  expect(settled).toBe(false);
  expect(query).toHaveBeenCalledTimes(2);
  settings.resolve([
    { key: "profile", value: JSON.stringify({ name: "Test" }) },
    { key: "preferences", value: JSON.stringify({ appLock: true, secureScreens: true }) },
  ]);
  expect(await restored).toBeNull();
  expect(getPreferences()).toMatchObject({ appLock: true, secureScreens: true });
  expect(getProfile().name).toBe("Test");

  const signedIn = localAdapter.signIn({ phone: "5550100", code: "123456" });
  await Bun.sleep(0);
  expect(await localAdapter.getToken()).toBeNull();
  chats.resolve([{ chat_id: "maya", pinned: 1, archived: 1, favorite: 0, unread: 5, mentioned: 0 }]);
  await signedIn;
  expect(findChat("maya")).toMatchObject({ pinned: true, archived: true, unread: 5 });
  updateChat("maya", { unread: 5 });
  await flushWrites();
  expect(run).not.toHaveBeenCalled();
  updateChat("maya", { unread: 0 });
  await flushWrites();
  expect(run).toHaveBeenCalledTimes(1);

  await localAdapter.signOut();
  const delayed = Promise.withResolvers<string>();
  secureGet.mockImplementationOnce(() => delayed.promise);
  const pending = localAdapter.getSession();
  await localAdapter.signOut();
  delayed.resolve(JSON.stringify({ id: "stale", phone: "5550100" }));
  expect(await pending).toBeNull();
});

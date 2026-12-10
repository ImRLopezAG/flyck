/// <reference types="bun" />
import { describe, expect, it } from "bun:test";
import {
  getPreferences,
  onPreferencesChange,
  preferencesStore,
  replacePreferences,
  setPreference,
} from "../src/app/preferences";
import { chatStore, readAll, resetChats, unreadChats, unreadCount, updateChat } from "../src/app/store";

describe("signal modules", () => {
  it("preferences: a store whose user changes are heard, while a restore is not", () => {
    const changes: string[] = [];
    const states: string[] = [];
    const stop = onPreferencesChange(() => changes.push(getPreferences().fontSize));
    const subscription = preferencesStore.subscribe((value) => states.push(value.fontSize));
    setPreference("fontSize", "large");
    setPreference("fontSize", "large");
    replacePreferences({ ...getPreferences(), fontSize: "small" });
    expect(changes).toEqual(["large"]);
    expect(states).toEqual(["large", "small"]);
    stop();
    subscription.unsubscribe();
    setPreference("fontSize", "medium");
  });

  it("chats: the unread count is derived from the chat store", () => {
    resetChats();
    expect(unreadCount.state).toBe(unreadChats(chatStore.state));
    readAll();
    expect(unreadCount.state).toBe(0);
    const id = chatStore.state.find((chat) => !chat.archived)!.id;
    updateChat(id, { unread: 3 });
    expect(unreadCount.state).toBe(1);
    resetChats();
  });
});

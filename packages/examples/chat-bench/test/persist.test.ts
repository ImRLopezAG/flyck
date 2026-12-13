/// <reference types="bun" />
import { describe, expect, it } from "bun:test";
import { CHATS } from "../src/lib/directory";
import { mergeChatState, parseStored } from "../src/lib/persist-rules";
import { formatBytes } from "../src/app/settings/$page/modules/helpers/units";

describe("stored state", () => {
  it("puts stored flags over the directory's chats and ignores unknown chats", () => {
    const [first] = CHATS;
    const merged = mergeChatState(CHATS, [
      { chatId: first!.id, pinned: true, archived: true, favorite: true, unread: 2.7, mentioned: false },
      { chatId: "nobody", pinned: true, archived: false, favorite: false, unread: 1, mentioned: false },
    ]);
    expect(merged).toHaveLength(CHATS.length);
    expect(merged[0]).toMatchObject({ pinned: true, archived: true, favorite: true, unread: 2 });
    expect(merged.slice(1)).toEqual(CHATS.slice(1));
  });

  it("reads stored JSON, and nothing from a missing or broken value", () => {
    expect(parseStored('{"a":1}')).toEqual({ a: 1 });
    expect(parseStored(undefined)).toBeUndefined();
    expect(parseStored("{broken")).toBeUndefined();
  });
});

describe("formatBytes", () => {
  it("shows bytes, kilobytes and megabytes", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(48 * 1024)).toBe("48 KB");
    expect(formatBytes(3.25 * 1024 * 1024)).toBe("3.3 MB");
  });
});

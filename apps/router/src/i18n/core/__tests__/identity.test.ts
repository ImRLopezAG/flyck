import { describe, expect, it } from "vite-plus/test";
import { collectSourceMessages, messageId } from "../../config";

describe("message identity", () => {
  it("gives shared literal text one id with sorted locations", () => {
    const { messages, collisions } = collectSourceMessages([
      { message: "Save", location: "src/b.tsx:4" },
      { message: "Save", location: "src/a.tsx:9" },
    ]);

    expect(collisions).toEqual([]);
    expect(Object.keys(messages)).toEqual([messageId({ message: "Save" })]);
    expect(Object.values(messages)[0]!.locations).toEqual(["src/a.tsx:9", "src/b.tsx:4"]);
  });

  it("splits the same text by distinct explicit ids", () => {
    const { messages } = collectSourceMessages([
      { message: "Open", id: "menu.open", location: "a.tsx:1" },
      { message: "Open", id: "door.open", location: "b.tsx:1" },
      { message: "Open", location: "c.tsx:1" },
    ]);

    expect(Object.keys(messages)).toHaveLength(3);
  });

  it("tags explicit ids separately from literal digests", () => {
    expect(messageId({ message: "Save", id: "Save" })).not.toBe(messageId({ message: "Save" }));
  });

  it("excludes metadata, keeps whitespace, and avoids nesting punctuation", () => {
    const plain = messageId({ message: "Hi" });

    const withMetadata = {
      message: "Hi",
      description: "greeting",
      location: "a:1",
    };

    expect(messageId(withMetadata)).toBe(plain);
    expect(messageId({ message: "Hi " })).not.toBe(plain);
    expect(messageId({ message: "Hi", id: "a.b.c" })).toMatch(/^explicit_[A-Za-z0-9_-]+$/);
    expect(plain).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(messageId({ message: "Hi" })).toBe(plain);
  });

  it("reports differing texts that claim one explicit id", () => {
    const { collisions } = collectSourceMessages([
      { message: "Open", id: "x", location: "a.tsx:1" },
      { message: "Close", id: "x", location: "b.tsx:1" },
    ]);

    expect(collisions).toEqual([expect.objectContaining({ explicitId: "x", messages: ["Close", "Open"] })]);
  });
});

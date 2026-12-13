/// <reference types="bun" />
import { describe, expect, it } from "bun:test";
import { generateMessages, type GeneratedMessage } from "../scripts/generate-messages";
import {
  composerAction,
  composerHeight,
  composerTextWidth,
} from "../src/app/_tabs/chats/$chatId/modules/helpers/composer";
import { ChatEngine, type Message, type MessageRow } from "../src/app/_tabs/chats/modules/helpers/engine";
import { metaRoom } from "../src/app/_tabs/chats/modules/helpers/format";
import { chatLayout } from "../src/app/_tabs/chats/modules/helpers/metrics";
import { isPlain, parseRich, shownText, type RichRun } from "../src/app/_tabs/chats/modules/helpers/rich-text";

const styles = (runs: RichRun[]) =>
  runs.map((run) =>
    [
      run.text,
      run.bold && "b",
      run.italic && "i",
      run.strike && "s",
      run.code && "c",
      run.link !== "" && `→${run.link}`,
    ]
      .filter(Boolean)
      .join(" "),
  );

describe("rich text", () => {
  it("reads bold, italic, strikethrough and inline code", () => {
    expect(styles(parseRich("*hi* there _you_ ~no~ `x = 1`"))).toEqual([
      "hi b",
      " there ",
      "you i",
      " ",
      "no s",
      " ",
      "x = 1 c",
    ]);
  });

  it("nests styles", () => {
    expect(styles(parseRich("*bold _both_ bold*"))).toEqual(["bold  b", "both b i", " bold b"]);
  });

  it("finds links and leaves a sentence's punctuation out of them", () => {
    expect(styles(parseRich("see https://example.org/a. or www.example.net!"))).toEqual([
      "see ",
      "https://example.org/a →https://example.org/a",
      ". or ",
      "www.example.net →https://www.example.net",
      "!",
    ]);
  });

  it("leaves marks inside words, around spaces and across lines alone", () => {
    for (const text of ["a*b*c", "2 * 3 * 4", "snake_case_name", "* not bold *", "*open\nclose*", "**"]) {
      expect(parseRich(text)).toEqual([{ text, bold: false, italic: false, strike: false, code: false, link: "" }]);
      expect(isPlain(parseRich(text))).toBe(true);
    }
  });

  it("keeps a plain message's text as written", () => {
    const text = "On my way 🚲, see you at 5";
    expect(shownText(parseRich(text))).toBe(text);
    expect(isPlain(parseRich(text))).toBe(true);
  });
});

describe("formatted messages in the conversation", () => {
  const messages = generateMessages() as GeneratedMessage[];
  const rich = messages.filter((message) => message.text !== undefined && !isPlain(parseRich(message.text)));

  it("format about one text in nine", () => {
    const texts = messages.filter((message) => message.type === "text").length;
    expect(rich.length / texts).toBeGreaterThan(0.08);
    expect(rich.length / texts).toBeLessThan(0.14);
  });

  it("are measured as rich text, at the size the native side gives, with room for the time", () => {
    const seen: RichRun[][] = [];
    const engine = new ChatEngine({
      messages: messages as Message[],
      layout: chatLayout(390),
      measure: (texts) => texts.map(() => 22),
      measureRich: (texts) => {
        seen.push(...texts);
        return texts.map((runs) => ({ width: 100 + runs.length, height: 44 }));
      },
      now: () => Date.UTC(2025, 8, 10, 12) / 1000,
    });
    const rows = engine.items().filter((item) => item.type === "text" && (item.data as MessageRow).rich !== undefined);
    expect(rows.length).toBeGreaterThan(10);
    for (const item of rows) {
      const row = item.data as MessageRow;
      expect(row.richHeight).toBe(44);
      expect(row.richWidth).toBe(100 + row.rich!.length);
      // 44 of text, 6 + 7 of padding, and the gap above.
      expect(item.height).toBe((row.first ? 6 : 2) + 6 + 44 + 7);
      expect(row.rich!.at(-1)!.text).toBe(metaRoom(row.me));
    }
    expect(seen.length).toBeGreaterThanOrEqual(rows.length);
  });

  it("are measured as plain text when the native side cannot measure rich text", () => {
    const measured: string[] = [];
    const engine = new ChatEngine({
      messages: messages as Message[],
      layout: chatLayout(390),
      measure: (texts) => {
        measured.push(...texts);
        return texts.map(() => 22);
      },
      now: () => Date.UTC(2025, 8, 10, 12) / 1000,
    });
    engine.items();
    expect(measured.some((text) => text.startsWith("*") || text.includes("`"))).toBe(false);
  });
});

describe("composer", () => {
  it("shows the microphone until there is text, then send", () => {
    expect(composerAction("")).toBe("mic");
    expect(composerAction("   \n ")).toBe("mic");
    expect(composerAction("hi")).toBe("send");
    expect(composerAction("  hi  ")).toBe("send");
  });

  it("grows the field with its text, up to its most", () => {
    const bounds = { min: 36, max: 120, padding: 16 };
    expect(composerHeight(0, bounds)).toBe(36);
    expect(composerHeight(20.3, bounds)).toBe(37);
    expect(composerHeight(400, bounds)).toBe(120);
  });

  it("gives the text the camera's room while there is text", () => {
    expect(composerTextWidth(390, "send") - composerTextWidth(390, "mic")).toBe(40);
  });
});

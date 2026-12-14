import { expect, it } from "vite-plus/test";
import { MarkdownStream } from "../src/stream";
import { inline } from "../src/inline";

const source =
  "# Title\r\n- **hi** 🙂\n2. *two*\n> ~~no~~\n\n| a | b |\n| --- | :---: |\n| x | `y` |\n~~~js\n**literal**\n\n~~~\n[go](https://example.org)";
const parse = (text: string) => new MarkdownStream().update(text, false).flat();

it("reconciles every split, including CRLF, surrogate pairs, separators and fences", () => {
  const expected = parse(source);
  for (let index = 0; index <= source.length; index++) {
    const parser = new MarkdownStream();
    parser.update(source.slice(0, index), true);
    expect(parser.update(source, true).flat()).toEqual(expected);
    expect(parser.update(source, false).flat()).toEqual(expected);
  }
  expect(expected.map((b) => b.cells.map((cell) => cell.map((run) => run.text).join("")))).toEqual([
    ["Title"],
    ["•  hi 🙂"],
    ["2. two"],
    ["┃  no"],
    ["a", "b"],
    ["x", "y"],
    ["**literal**"],
    [" "],
    ["go"],
  ]);
  expect(expected[0]?.heading).toBe(1);
  expect(expected[4]?.cells[1]?.[0]?.bold).toBe(true);
  expect(expected[5]?.cells[1]?.[0]?.code).toBe(true);
  expect(expected[6]?.cells[0]?.[0]?.code).toBe(true);
});

it("leaves unfinished inline marks literal and respects fence length", () => {
  expect(
    inline("**half")
      .map((run) => run.text)
      .join(""),
  ).toBe("**half");
  expect(inline("**half**")[0]).toMatchObject({ bold: true, text: "half" });
  expect(
    inline("snake_case_name")
      .map((run) => run.text)
      .join(""),
  ).toBe("snake_case_name");
  expect(parse("````\n```\n# still code").map((b) => b.cells[0]?.[0]?.code)).toEqual([true, true]);
  expect(parse("a | b\n--- | ---\nx | y")[1]?.cells.length).toBe(2);
});

it("only activates explicit web URLs and treats HTML as text", () => {
  for (const url of [
    "javascript:alert",
    "data:text/html,hi",
    "file:///etc",
    "//host",
    "https://",
    "https://x@evil",
    "https://x\\evil",
    "https://x/\u0000",
    "https://x/\u202e",
    "intent://app",
  ]) {
    expect(inline("[x](" + url + ")").some((run) => run.link)).toBe(false);
  }
  expect(inline("[x](HTTPS://example.org/a?b=c#d)")[0]?.link).toBe("HTTPS://example.org/a?b=c#d");
  expect(inline("<script>test</script>")[0]?.text).toBe("<script>test</script>");
  expect(inline("[".repeat(20000) + "x")[0]?.text.length).toBe(20001);
});

it("retains pages, only tokenizes the tail, and resets after edits", () => {
  const parser = new MarkdownStream();
  let text = "line\n".repeat(128);
  const first = parser.update(text, true)[0];
  for (let i = 0; i < 1000; i++) {
    text += "**x**\n";
    expect(parser.update(text, true)[0]).toBe(first);
  }
  expect(parser.stats.scanned).toBe(text.length);
  expect(parser.stats.parsed).toBeLessThan(text.length);
  expect(parser.update("new", false).flat()).toEqual(parse("new"));
  expect(parser.stats.resets).toBe(1);
  expect(parser.update("", false).flat()).toEqual([]);
});

it("caps provisional tokenization and restores formatting on finalization", () => {
  const parser = new MarkdownStream();
  let text = "**" + "z".repeat(2048);
  for (let i = 0; i < 500; i++) parser.update((text += "a"), true);
  expect(parser.stats.parsed).toBe(0);
  expect(parser.update(text + "**", false).flat()[0]?.cells[0]?.[0]?.bold).toBe(true);
});

it("keeps escaped separators and split surrogate pairs intact", () => {
  const table = parse("a | b\n--- | ---\nx | y\\|");
  expect(table[1]?.cells[1]?.map((run) => run.text).join("")).toBe("y|");
  const parser = new MarkdownStream();
  expect(parser.update("\ud83d", true).flat()).toEqual([]);
  expect(parser.update("🙂", false).flat()).toEqual(parse("🙂"));
});

it("resets fence and table context on a longer replacement", () => {
  const parser = new MarkdownStream();
  parser.update("~~~\ncode\n", true);
  const replacement = "a | b\n--- | ---\nhello | there";
  expect(parser.update(replacement, true).flat()).toEqual(parse(replacement));
  expect(parser.update("plain text\nnew message", false).flat()).toEqual(parse("plain text\nnew message"));
});

/// <reference types="bun" />
import { describe, expect, it } from "bun:test";
import { attachmentLabel, toAttachment } from "../src/experiences/chat/attachments";
import { blocksText, parseInline, parseMarkdown, type MarkdownRun } from "../src/experiences/chat/markdown";
import { ChatSession, MAX_ATTACHMENTS } from "../src/experiences/chat/session";
import {
  chunksOf,
  demoProvider,
  demoReply,
  readReply,
  Utf8Stream,
  type ChatChunk,
  type ChatProvider,
  type ProviderAttachment,
} from "../src/experiences/chat/stream";

const styles = (runs: MarkdownRun[]) =>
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

async function* from(chunks: readonly ChatChunk[]) {
  for (const chunk of chunks) yield chunk;
}

const never = () => new AbortController().signal;

const photo: ProviderAttachment = {
  uri: "file:///tmp/a.jpg",
  kind: "image",
  mimeType: "image/jpeg",
  name: "a.jpg",
  width: 4,
  height: 3,
};

/** A provider whose chunks the test releases one at a time. */
function gated() {
  const queue: ((value: void) => void)[] = [];
  let requests = 0;
  let closed = false;
  const provider: ChatProvider = async function* ({ signal }) {
    requests++;
    try {
      for (const chunk of ["Hel", "lo ", "the", "re"]) {
        await new Promise<void>((resolve, reject) => {
          queue.push(resolve);
          signal.addEventListener(
            "abort",
            () => {
              queue.splice(queue.indexOf(resolve), 1);
              reject(new Error("aborted"));
            },
            { once: true },
          );
        });
        yield chunk;
      }
    } finally {
      closed = true;
    }
  };
  const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
  /** Waits until the provider asks for its next chunk, releases it and lets it arrive. */
  const step = async () => {
    for (let i = 0; i < 50 && queue.length === 0; i++) await tick();
    queue.shift()?.();
    await tick();
  };
  return { provider, step, requests: () => requests, closed: () => closed };
}

describe("markdown", () => {
  it("reads emphasis, strikethrough, inline code and links", () => {
    expect(styles(parseInline("**bold** and *it* ~~gone~~ `x = 1` [docs](https://a.dev)"))).toEqual([
      "bold b",
      " and ",
      "it i",
      " ",
      "gone s",
      " ",
      "x = 1 c",
      " ",
      "docs →https://a.dev",
    ]);
  });

  it("nests emphasis and keeps snake_case and lone marks literal", () => {
    expect(styles(parseInline("*a **b** c*"))).toEqual(["a  i", "b b i", " c i"]);
    expect(styles(parseInline("call snake_case_name with 2 * 3"))).toEqual(["call snake_case_name with 2 * 3"]);
    expect(styles(parseInline("\\*not\\* italic"))).toEqual(["*not* italic"]);
  });

  it("drops unsafe link targets and trims sentence punctuation from autolinks", () => {
    expect(styles(parseInline("[x](javascript:alert(1))"))).toEqual(["x)"]);
    expect(styles(parseInline("see www.example.com."))).toEqual([
      "see ",
      "www.example.com →https://www.example.com",
      ".",
    ]);
  });

  it("parses headings, lists, quotes, rules and fenced code", () => {
    const blocks = parseMarkdown("# Title\n\n- one\n- two\n1. first\n> quoted\n---\n```ts\nconst a = 1;\n```\nafter");
    expect(blocks.map((block) => block.type)).toEqual([
      "heading",
      "list",
      "list",
      "quote",
      "rule",
      "code",
      "paragraph",
    ]);
    expect(blocks[5]).toEqual({ type: "code", language: "ts", code: "const a = 1;", closed: true });
    expect(blocksText(blocks)).toBe("Title\n\n• one\n• two\n\n1. first\n\nquoted\n\nconst a = 1;\n\nafter");
  });

  it("shows an unclosed fence as an open code block while the reply streams", () => {
    const blocks = parseMarkdown("Here:\n```py\nprint(1)\n**not bold**");
    expect(blocks[1]).toEqual({ type: "code", language: "py", code: "print(1)\n**not bold**", closed: false });
  });

  it("parses every prefix of a streamed reply into the final blocks at the end", () => {
    const text = demoReply({ role: "user", content: "fences", attachments: [photo] });
    for (let end = 0; end <= text.length; end++) expect(() => parseMarkdown(text.slice(0, end))).not.toThrow();
    const blocks = parseMarkdown(text);
    expect(blocks.find((block) => block.type === "code")).toMatchObject({ closed: true, language: "ts" });
  });
});

describe("streaming chunk boundaries", () => {
  it("joins chunks split inside marks, fences and words", async () => {
    const text = "**bo" + "ld** and\n``" + "`js\nx\n`" + "``";
    const seen: string[] = [];
    const result = await readReply(from(["**bo", "ld** and\n``", "`js\nx\n`", "``"]), {
      signal: never(),
      onText: (t) => seen.push(t),
    });
    expect(result).toEqual({ text, outcome: "done" });
    expect(seen.at(-1)).toBe(text);
    expect(parseMarkdown(result.text).map((block) => block.type)).toEqual(["paragraph", "code"]);
  });

  it("never shows half of a surrogate pair split across string chunks", async () => {
    const emoji = "😀";
    const seen: string[] = [];
    const result = await readReply(from(["a", emoji[0]!, emoji[1]! + "b"]), {
      signal: never(),
      onText: (t) => seen.push(t),
    });
    expect(result.text).toBe("a😀b");
    expect(seen).toEqual(["a", "a😀b"]);
  });

  it("decodes UTF-8 bytes split at every position", async () => {
    const text = "héllo — 😀 ✓";
    const bytes = new TextEncoder().encode(text);
    for (let cut = 0; cut <= bytes.length; cut++) {
      const result = await readReply(from([bytes.slice(0, cut), bytes.slice(cut)]), {
        signal: never(),
        onText: () => {},
      });
      expect(result.text).toBe(text);
    }
    const one = new Utf8Stream();
    expect([...bytes].map((byte) => one.push(Uint8Array.of(byte))).join("") + one.end()).toBe(text);
  });

  it("marks a byte stream cut mid-character with U+FFFD", async () => {
    const bytes = new TextEncoder().encode("ok😀");
    const result = await readReply(from([bytes.slice(0, 4)]), { signal: never(), onText: () => {} });
    expect(result.text).toBe("ok�");
  });

  it("splits demo replies into chunks that rejoin exactly", () => {
    const text = demoReply(undefined);
    expect(chunksOf(text, 3).join("")).toBe(text);
    expect(chunksOf(text, 3).length).toBeGreaterThan(10);
  });
});

describe("cancellation", () => {
  it("stops at once, keeps what arrived and closes the provider", async () => {
    const gate = gated();
    const session = new ChatSession(gate.provider);
    const done = session.send("hi");
    await gate.step();
    await gate.step();
    expect(session.getSnapshot().messages.at(-1)).toMatchObject({ text: "Hello ", state: "streaming" });
    expect(session.getSnapshot().status).toBe("streaming");
    session.stop();
    await done;
    expect(session.getSnapshot().messages.at(-1)).toMatchObject({ text: "Hello ", state: "stopped" });
    expect(session.getSnapshot().status).toBe("idle");
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(gate.closed()).toBe(true);
  });

  it("aborts a demo reply's timer without waiting for the next chunk", async () => {
    const session = new ChatSession(demoProvider({ delayMs: 10_000 }));
    const done = session.send("hi");
    const started = Date.now();
    session.stop();
    await done;
    expect(Date.now() - started).toBeLessThan(1_000);
    expect(session.getSnapshot().messages.at(-1)!.state).toBe("stopped");
  });

  it("retries a stopped reply with the same question", async () => {
    const gate = gated();
    const session = new ChatSession(gate.provider);
    const first = session.send("hi");
    await gate.step();
    session.stop();
    await first;
    const again = session.retry();
    for (let i = 0; i < 4; i++) await gate.step();
    await again;
    const { messages } = session.getSnapshot();
    expect(messages.map((message) => [message.role, message.text, message.state])).toEqual([
      ["user", "hi", "done"],
      ["assistant", "Hello there", "done"],
    ]);
    expect(gate.requests()).toBe(2);
  });

  it("reports a failed provider and recovers on retry", async () => {
    const session = new ChatSession(demoProvider({ delayMs: 1, failFirst: true }));
    await session.send("hi");
    expect(session.getSnapshot().status).toBe("error");
    expect(session.getSnapshot().messages.at(-1)).toMatchObject({
      state: "failed",
      error: "The demo provider failed on purpose.",
    });
    await session.retry();
    expect(session.getSnapshot().status).toBe("idle");
    expect(session.getSnapshot().messages.at(-1)!.text).toBe(
      demoReply({ role: "user", content: "hi", attachments: [] }),
    );
  });

  it("refuses to send while a reply streams, and stops it when its message is deleted", async () => {
    const gate = gated();
    const session = new ChatSession(gate.provider);
    const done = session.send("hi");
    expect(session.canSend("again")).toBe(false);
    const reply = session.getSnapshot().messages.at(-1)!;
    session.remove(reply.id);
    await done;
    expect(session.getSnapshot().messages.map((message) => message.role)).toEqual(["user"]);
    expect(session.getSnapshot().status).toBe("idle");
  });
});

describe("attachments", () => {
  it("caps a message's files and sends them with it", async () => {
    let received: readonly ProviderAttachment[] = [];
    const session = new ChatSession(async function* ({ messages }) {
      received = messages.at(-1)!.attachments;
      yield "ok";
    });
    const many = Array.from({ length: MAX_ATTACHMENTS + 2 }, (_, i) => ({ ...photo, uri: `file:///tmp/${i}.jpg` }));
    expect(session.attach(many)).toBe(2);
    session.detach("file:///tmp/0.jpg");
    expect(session.getSnapshot().draftAttachments).toHaveLength(MAX_ATTACHMENTS - 1);
    expect(session.canSend("")).toBe(true);
    await session.send("");
    expect(received.map((file) => file.uri)).toEqual(["file:///tmp/1.jpg", "file:///tmp/2.jpg", "file:///tmp/3.jpg"]);
    expect(session.getSnapshot().draftAttachments).toEqual([]);
  });

  it("names and types picked files the picker left blank", () => {
    const file = toAttachment(
      { uri: "file:///v", type: "video", width: -1, height: 9, mimeType: "", fileName: " " },
      1,
    );
    expect(file).toEqual({
      uri: "file:///v",
      kind: "video",
      mimeType: "video/mp4",
      name: "video-2",
      width: 0,
      height: 9,
    });
    expect(attachmentLabel(file)).toBe("Video, video-2");
  });
});

it("does not resend an earlier prompt after the failed question was deleted", async () => {
  let calls = 0;
  const session = new ChatSession(async function* () {
    if (++calls > 1) throw new Error("offline");
    yield "First reply";
  });
  await session.send("First");
  await session.send("Second");
  session.remove(session.getSnapshot().messages[2]!.id);
  await session.retry();
  expect(calls).toBe(2);
  expect(session.getSnapshot().messages[1]?.text).toBe("First reply");
});

it("keeps emphasis and links on a continued list item", () => {
  const [block] = parseMarkdown("- **Bold** [site](https://example.com)\n  continuation");
  if (block?.type !== "list") throw new Error("Expected a list");
  expect(block.items[0]?.runs[0]?.bold).toBe(true);
  expect(block.items[0]?.runs[2]?.link).toBe("https://example.com");
});

it("can stop while a provider is still opening", async () => {
  const session = new ChatSession(() => new Promise(() => {}));
  const pending = session.send("hello");
  session.stop();
  await pending;
  expect(session.getSnapshot().messages.at(-1)?.state).toBe("stopped");
}, 200);

it("replaces invalid Unicode scalars in provider bytes", () => {
  const decoder = new Utf8Stream();
  expect(decoder.push(Uint8Array.of(0xf4, 0x90, 0x80, 0x80, 0x41))).toEndWith("�A");
  expect(decoder.push(Uint8Array.of(0xc0, 0x80))).not.toContain("\u0000");
});

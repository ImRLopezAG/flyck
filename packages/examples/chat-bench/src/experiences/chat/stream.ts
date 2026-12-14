// A provider-neutral streaming reply. A provider is any function that turns the conversation into
// chunks of text (strings, or UTF-8 bytes as a fetch body gives them); the screen does not know
// which model or server answers. Chunks may split anywhere: inside a word, a Markdown mark, a code
// fence or a multi-byte character.

/** A file the user attached, as a provider receives it. */
export interface ProviderAttachment {
  /** A `file://` URL of a temporary copy. */
  uri: string;
  kind: "image" | "video";
  mimeType: string;
  name: string;
  width: number;
  height: number;
}

export interface ProviderMessage {
  role: "user" | "assistant";
  content: string;
  attachments: readonly ProviderAttachment[];
}

export interface ChatRequest {
  messages: readonly ProviderMessage[];
  /** Aborted when the user stops the reply or leaves the screen. Pass it on to `fetch`. */
  signal: AbortSignal;
}

export type ChatChunk = string | Uint8Array;

/** Answers a conversation with a stream of chunks. */
export type ChatProvider = (request: ChatRequest) => AsyncIterable<ChatChunk> | Promise<AsyncIterable<ChatChunk>>;

/**
 * Decodes UTF-8 bytes that arrive in pieces, holding back a character split across chunks. Written
 * out because the native JavaScript runtime has no `TextDecoder`.
 */
export class Utf8Stream {
  private static readonly minimum = [0, 0, 0x80, 0x800, 0x10000];
  private pending: number[] = [];

  push(bytes: Uint8Array): string {
    const data = this.pending.length === 0 ? bytes : Uint8Array.from([...this.pending, ...bytes]);
    this.pending = [];
    let out = "";
    let i = 0;
    while (i < data.length) {
      const byte = data[i]!;
      const size = byte < 0x80 ? 1 : byte >> 5 === 0b110 ? 2 : byte >> 4 === 0b1110 ? 3 : byte >> 3 === 0b11110 ? 4 : 0;
      if (size === 0) {
        out += "�";
        i++;
        continue;
      }
      if (i + size > data.length) {
        this.pending = Array.from(data.subarray(i));
        break;
      }
      let point = size === 1 ? byte : byte & (0xff >> (size + 1));
      let valid = true;
      for (let k = 1; k < size; k++) {
        const next = data[i + k]!;
        if (next >> 6 !== 0b10) valid = false;
        point = (point << 6) | (next & 0x3f);
      }
      const minimum = Utf8Stream.minimum[size]!;
      if (!valid || point < minimum || point > 0x10ffff || (point >= 0xd800 && point <= 0xdfff)) {
        out += "�";
        i++;
        continue;
      }
      out += String.fromCodePoint(point);
      i += size;
    }
    return out;
  }

  /** What is left when the stream ends: a cut-off character becomes U+FFFD. */
  end(): string {
    const left = this.pending.length > 0 ? "�" : "";
    this.pending = [];
    return left;
  }
}

export type StreamOutcome = "done" | "stopped";

export interface StreamOptions {
  signal: AbortSignal;
  /** Called with the whole text so far after each chunk that adds to it. */
  onText: (text: string) => void;
}

/**
 * Reads a provider's chunks into text. Resolves "done" at the stream's end, or "stopped" as soon
 * as `signal` aborts (closing the provider's iterator), keeping what had arrived. A provider error
 * rejects with it.
 */
export async function readReply(
  source: ReturnType<ChatProvider>,
  { signal, onText }: StreamOptions,
): Promise<{ text: string; outcome: StreamOutcome }> {
  const bytes = new Utf8Stream();
  let text = "";
  // A lone high surrogate at a string chunk's end waits for its pair.
  let held = "";
  if (signal.aborted) return { text, outcome: "stopped" };
  let cancel!: () => void;
  const aborted = new Promise<"stopped">((resolve) => {
    cancel = () => resolve("stopped");
    signal.addEventListener("abort", cancel, { once: true });
  });
  try {
    const stream = await Promise.race([source, aborted]);
    if (stream === "stopped" || signal.aborted) return { text, outcome: "stopped" };
    const iterator = stream[Symbol.asyncIterator]();
    for (;;) {
      const next = await Promise.race([iterator.next(), aborted]);
      if (next === "stopped" || signal.aborted) {
        void Promise.resolve(iterator.return?.()).catch(() => {});
        return { text: text + held, outcome: "stopped" };
      }
      if (next.done === true) break;
      let piece = held + (typeof next.value === "string" ? next.value : bytes.push(next.value));
      held = "";
      const last = piece.charCodeAt(piece.length - 1);
      if (last >= 0xd800 && last <= 0xdbff) {
        held = piece.slice(-1);
        piece = piece.slice(0, -1);
      }
      if (piece !== "") {
        text += piece;
        onText(text);
      }
    }
  } catch (error) {
    if (signal.aborted) return { text: text + held, outcome: "stopped" };
    throw error;
  } finally {
    signal.removeEventListener("abort", cancel);
  }
  const tail = held + bytes.end();
  if (tail !== "") {
    text += tail;
    onText(text);
  }
  return { text, outcome: "done" };
}

const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason);
    const cancel = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", cancel);
      resolve();
    }, ms);
    signal.addEventListener("abort", cancel, { once: true });
  });

/** Splits text into the ragged pieces a network stream gives. */
export function chunksOf(text: string, seed = 7): string[] {
  const out: string[] = [];
  let state = seed;
  for (let i = 0; i < text.length;) {
    state = (state * 1103515245 + 12345) & 0x7fffffff;
    const size = 2 + (state % 9);
    out.push(text.slice(i, i + size));
    i += size;
  }
  return out;
}

/** A reply the demo provider writes about what the user sent. */
export function demoReply(message: ProviderMessage | undefined): string {
  const asked = message?.content.trim() ?? "";
  const files = message?.attachments ?? [];
  const lines = [
    `## ${asked === "" ? "Here is a sample reply" : "You asked about it"}`,
    "",
    asked === "" ? "This screen streams replies from any provider." : `> ${asked.split("\n")[0]}`,
    "",
  ];
  if (files.length > 0) {
    lines.push(
      `You attached **${files.length}** ${files.length === 1 ? "file" : "files"}:`,
      ...files.map((file) => `- \`${file.name}\` (${file.kind}, ${file.width}×${file.height})`),
      "",
    );
  }
  lines.push(
    "Replies render as *native* text with **bold**, ~~strikethrough~~, `inline code` and links such as https://example.com.",
    "",
    "```ts",
    "const reply = await provider({ messages, signal });",
    "for await (const chunk of reply) render(chunk);",
    "```",
    "",
    "1. Stop ends the reply and keeps what arrived.",
    "2. Retry asks again.",
  );
  return lines.join("\n");
}

/**
 * A provider that needs no network: it streams `demoReply` in ragged chunks at a reading pace and
 * stops when the request's signal aborts. Replace it with one that calls a real model.
 */
export function demoProvider({
  delayMs = 40,
  failFirst = false,
}: { delayMs?: number; failFirst?: boolean } = {}): ChatProvider {
  let calls = 0;
  return async function* demo({ messages, signal }) {
    calls++;
    const last = [...messages].reverse().find((message) => message.role === "user");
    if (failFirst && calls === 1) {
      await wait(delayMs * 4, signal);
      throw new Error("The demo provider failed on purpose.");
    }
    for (const chunk of chunksOf(demoReply(last), calls)) {
      await wait(delayMs, signal);
      yield chunk;
    }
  };
}

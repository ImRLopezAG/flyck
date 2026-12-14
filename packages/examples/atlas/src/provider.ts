import type { ChatProvider } from "./generated/registry-lab/ai-chat";

export const model = "qwen2.5:0.5b";

// Nitro delivers raw bytes. Split on LF before decoding so a multibyte character
// spanning network reads stays intact, including on runtimes without TextDecoder.
export async function readReply(
  reader: { read(): Promise<{ done: boolean; value?: Uint8Array }> },
  emit: (delta: string) => void,
) {
  let line = "";
  function flush() {
    if (!line) return false;
    const row = JSON.parse(decodeURIComponent(line));
    line = "";
    if (row.error || typeof row.message?.content !== "string") throw new Error("Invalid Ollama response");
    if (row.message.content) emit(row.message.content);
    return row.done === true;
  }
  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      if (flush()) return;
      throw new Error("Incomplete Ollama reply");
    }
    for (const byte of value!) {
      if (byte === 10) {
        if (flush()) return;
      } else if (byte !== 13) {
        if (line.length >= 3 * 65536) throw new Error("Oversized Ollama row");
        line += "%" + byte.toString(16).padStart(2, "0");
      }
    }
  }
}

export const local: ChatProvider = async ({ messages, signal, text }) => {
  const response = await fetch("http://127.0.0.1:11439/api/chat", {
    method: "POST",
    signal,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      stream: true,
      options: { num_predict: 384 },
      messages: [
        { role: "system", content: "Give brief answers in Markdown." },
        ...messages.map(({ role, parts }) => ({
          role,
          content: parts.map((p) => (p.type === "text" ? p.text : "")).join(""),
        })),
      ],
    }),
  });
  if (!response.ok || !response.body) throw new Error("Local model unavailable");
  const reader = response.body.getReader();
  try {
    await readReply(reader, text);
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
};

export const offline: ChatProvider = async ({ messages, signal, text, part }) => {
  const parts = messages.at(-1)?.parts ?? [];
  const code = parts.some((p) => p.type === "text" && /code/i.test(p.text));
  const reply = parts.some((p) => p.type === "attachment")
    ? "**palette.json** uses Zinc for the base and indigo for the accent. Switch themes on the home screen to compare them."
    : code
      ? "Here's a **TypeScript** example.\n\n```ts\nconst greet = (name: string) =>\n  `Hello, ${name}!`;\n```"
      : "## A weekend in Kyoto\n\n- **Saturday** · Walk the bamboo grove in Arashiyama.\n- **Sunday** · Visit Fushimi Inari at sunrise.\n\nPack comfortable shoes and a transit card.";
  for (const chunk of reply.match(/\S+\s*/g) ?? []) {
    await new Promise<void>((resolve) => setTimeout(resolve, 180));
    if (signal.aborted) return;
    text(chunk);
  }
  if (code)
    part({
      type: "sources",
      sources: [
        {
          id: "typescript",
          title: "TypeScript Handbook",
          url: "https://www.typescriptlang.org/docs/handbook/2/functions.html",
        },
      ],
    });
  part({ type: "public-summary", summary: "This is a scripted example. No network request was made." });
};

// Plain decisions the chat screens make, kept free of imports so they run under `bun test`.

/** The chat a notification or link points at: `chat://chats/7`, `https://…/chats/7` or `/chats/7`. */
export function chatIdFromUrl(url: string | undefined): string | undefined {
  if (url === undefined) return undefined;
  let path: string;
  try {
    const parsed = new URL(url, "chat://app");
    // A custom-scheme URL keeps its first segment in the host: chat://chats/7.
    path = parsed.protocol === "chat:" && parsed.host !== "app" ? `/${parsed.host}${parsed.pathname}` : parsed.pathname;
  } catch {
    return undefined;
  }
  const match = /^\/chats\/([^/]+)\/?$/.exec(path);
  return match?.[1] === undefined ? undefined : decodeURIComponent(match[1]);
}

/**
 * How a notification arriving in the foreground shows: not at all when it is about the chat
 * already open, since its message appears in the list, and as a banner otherwise.
 */
export function foregroundFor(url: string | undefined, openChatId: string | undefined): "none" | "banner" {
  const chat = chatIdFromUrl(url);
  return chat !== undefined && chat === openChatId ? "none" : "banner";
}

/**
 * A short line for a status text or toast. A native error on Android carries the Java exception
 * and its stack trace in its message, so only the first line shows, without the exception class.
 */
export function errorText(error: unknown, fallback: string): string {
  if (!(error instanceof Error)) return fallback;
  const firstLine = error.message.split("\n")[0]!.trim();
  const text = firstLine.replace(/^(?:[a-z_$][\w$]*\.)+[A-Z][\w$]*(?:Exception|Error):\s*/, "");
  return text === "" ? fallback : text;
}

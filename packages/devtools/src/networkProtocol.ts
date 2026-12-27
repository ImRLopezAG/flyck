// The Network panel's wire contract, shared by the app client and the panel page. Pure: the panel
// is bundled for the browser from source, so this module imports nothing.

/** Mock rules one window holds at once. */
export const MAX_MOCKS = 20;
/** Characters in a mock body. */
export const MAX_MOCK_BODY = 16 * 1024;
/** Captured requests one window keeps; the oldest are dropped first. */
export const MAX_CAPTURES = 50;
/** Characters in a mock URL. */
export const MAX_NETWORK_URL = 2048;
/** How long a replay may take before it is aborted. */
export const REPLAY_TIMEOUT_MS = 10_000;

export const MOCK_METHODS = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"] as const;
export type MockMethod = (typeof MOCK_METHODS)[number];
export const MOCK_CONTENT_TYPES = ["application/json", "text/plain"] as const;
export type MockContentType = (typeof MOCK_CONTENT_TYPES)[number];

/** What the panel can ask a window's network inspector to do. */
export type NetworkCommand =
  /** Answers every request with exactly this method and URL (fragment ignored) without touching the network. */
  | {
      type: "network";
      action: "mock";
      method: MockMethod;
      url: string;
      status: number;
      contentType: MockContentType;
      body: string;
    }
  | { type: "network"; action: "unmock"; id: string }
  | { type: "network"; action: "clearMocks" }
  | { type: "network"; action: "clearCaptures" }
  /** Sends a captured GET again, without headers, body, cookies or other credentials. */
  | { type: "network"; action: "replay"; captureId: string };

/** One request seen by the wrapper. It holds no headers, bodies or query values. */
export interface NetworkCapture {
  /** Opaque; it reveals nothing about the request. */
  id: string;
  method: string;
  /** Origin and path with identifier-like segments as `:id`, and query values as `•`. */
  url: string;
  at: number;
  state: "pending" | "ok" | "httpError" | "failed" | "aborted";
  status?: number;
  durationMs?: number;
  /** Answered by a mock rule, which never reached the network. */
  mockId?: string;
  /** Whether the panel may replay it, or why not. */
  replay: "allowed" | "unsafeMethod" | "hasBody" | "sensitive" | "unsupportedUrl";
}

export interface NetworkMock {
  id: string;
  method: MockMethod;
  url: string;
  status: number;
  contentType: MockContentType;
  /** Body length in characters; the body itself stays in the app. */
  bodyLength: number;
  hits: number;
}

export interface NetworkReplay {
  captureId: string;
  state: "running" | "done" | "denied" | "failed";
  status?: number;
  durationMs?: number;
  /** Why it was denied or failed, as a short code such as `unknownCapture` or `redirected`. */
  reason?: string;
}

export interface NetworkState {
  /** Why nothing is captured or mocked, such as outside development or without a global fetch. */
  unavailable?: string;
  captures: NetworkCapture[];
  mocks: NetworkMock[];
  /** Captures dropped because the list was full, since the last clear. */
  dropped: number;
  replay?: NetworkReplay;
  /** The last command the window refused, such as `tooManyMocks` or `sensitiveUrl`. */
  rejected?: string;
}

/** Query names that suggest a credential: these fragments anywhere, or these names exactly. */
const SENSITIVE_PART =
  /token|secret|passw|pwd|auth|session|api[_-]?key|access[_-]?key|private[_-]?key|signature|credential|jwt|bearer|otp|nonce|cookie/i;
const SENSITIVE_NAME = /^(?:key|sig|sid|code|pass|pin|ssn)$/i;
const isSensitiveKey = (key: string) => SENSITIVE_PART.test(key) || SENSITIVE_NAME.test(key);

/** `scheme://authority path ?query`, without a fragment; undefined for anything else. */
export function splitUrl(
  url: string,
): { scheme: string; authority: string; path: string; query: string | undefined } | undefined {
  if (url.length > MAX_NETWORK_URL || /[\s\\]/.test(url)) return undefined;
  const match = /^([a-z][a-z0-9+.-]*):\/\/([^/?#]*)([^?#]*)(?:\?([^#]*))?(?:#.*)?$/i.exec(url);
  if (match === null) return undefined;
  return { scheme: match[1]!.toLowerCase(), authority: match[2]!, path: match[3]!, query: match[4] };
}

const queryKeys = (query: string | undefined) =>
  query === undefined || query === ""
    ? []
    : query.split("&").map((pair) => {
        const key = pair.split("=")[0]!;
        try {
          return decodeURIComponent(key.replaceAll("+", " "));
        } catch {
          return key;
        }
      });

/**
 * Why a URL may not be mocked or replayed, or undefined when it may: only http(s), no user info in
 * the authority, no private path or nested URL, and no query parameter whose name suggests a credential.
 */
export function urlRisk(url: string): "unsupportedUrl" | "sensitive" | undefined {
  const parts = splitUrl(url);
  if (parts === undefined || (parts.scheme !== "http" && parts.scheme !== "https") || parts.authority === "")
    return "unsupportedUrl";
  if (parts.authority.includes("@") || privatePath(parts.path) || previouslyWithheldStart(parts.path) !== -1)
    return "sensitive";
  if (queryKeys(parts.query).some(isSensitiveKey)) return "sensitive";
  return nestedStart(parts.path) === -1 ? undefined : "sensitive";
}

/** The key mocks match on: the URL without its fragment, with scheme and host lowercased. */
export function matchKey(method: string, url: string): string | undefined {
  const parts = splitUrl(url);
  if (parts === undefined) return undefined;
  const query = parts.query === undefined ? "" : `?${parts.query}`;
  return `${method.toUpperCase()} ${parts.scheme}://${parts.authority.toLowerCase()}${parts.path || "/"}${query}`;
}

const isPrivatePart = (part: string) =>
  isSensitiveKey(part) || /^(?:reset|recover|verify|invite|eyJ[\w-]+\.|[a-z0-9_-]{24,})/i.test(part);

/** Whether the path names a credential, as its server reads it or once every layer of encoding is off. */
function privatePath(path: string) {
  let decoded: string;
  try {
    decoded = decodeURIComponent(path);
  } catch {
    return true;
  }
  return [decoded, decodeSegment(decoded)].some((text) => text.split("/").some(isPrivatePart));
}

/**
 * The segment with its ASCII escapes decoded until none is left, since a proxy behind a proxy
 * encodes its URL again. Every delimiter is ASCII, so a literal `%` or an escape that is not UTF-8
 * cannot keep one hidden. Each round shortens the text, which `MAX_NETWORK_URL` bounds.
 */
const decodeSegment = (segment: string) => {
  let current = segment;
  for (;;) {
    const next = current.replace(/%([0-7][0-9a-f])/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
    if (next === current) return current;
    current = next;
  }
};

/**
 * A URI whose scheme alone says it holds a contact, inline data or a script. URL parsers skip the
 * whitespace and control characters before a scheme. Other `name:value` segments are ordinary, as
 * in `/v1:batchGet`.
 */
const PRIVATE_SCHEME = /(?:^|\/)[\s\p{Cc}]*(?:mailto|tel|sms|data|javascript):/iu;
// Any scheme of two or more characters before `//`. A single slash completes only the schemes
// whose URLs parsers repair that way; `root:/Reports` and `v1:/items` are ordinary paths.
// Single-letter prefixes need a host or user info to distinguish them from drive letters.
const NESTED_SCHEME = /(?:^|[^a-z0-9+.-])(?:[a-z][a-z0-9+.-]+:\/\/|(?:https?|wss?|ftp|file):\/)/i;
const NESTED_HOST =
  /^(?:(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}|localhost|\[[\da-f.]*:[\da-f.]*:[\da-f:.]*\])\.?(?::\d+)?$/i;
const IPV4_HOST = /^(?:(?:25[0-5]|2[0-4]\d|1\d{2}|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d{2}|[1-9]?\d)\.?(?::\d+)?$/;
const UTF8_ESCAPE =
  /%(?:c[2-9a-f]|d[\da-f])%[89ab][\da-f]|%e[\da-f](?:%[89ab][\da-f]){2}|%f[0-4](?:%[89ab][\da-f]){3}/gi;

/** Finds a protocol-relative host or an authority with user info, even after a drive letter. */
function nestedAuthorityStart(segments: string[]): number {
  const path = segments.join("/");
  for (const match of path.matchAll(/(^|[^a-z0-9+.-])[a-z]:(\/+)(?=([^/?#]+))|(^|[^/])\/{2,}(?=([^/?#]+))/gi)) {
    const [, beforeScheme, driveSlashes, afterScheme, beforeSlashes, afterSlashes] = match;
    const authority = (afterScheme ?? afterSlashes)!;
    if (
      authority.indexOf("@", 1) === -1 &&
      (driveSlashes === "/" || (!NESTED_HOST.test(authority) && !IPV4_HOST.test(authority)))
    )
      continue;
    // If two slashes mark the URL, preserve the separator immediately before it.
    const offset = match.index + (beforeScheme !== undefined ? beforeScheme.length : beforeSlashes!.length + 1);
    let end = 0;
    return segments.findIndex((segment) => {
      end += segment.length + 1;
      return end > offset;
    });
  }
  return -1;
}

/** Preserve the redaction boundary of already withheld paths. */
function previouslyWithheldStart(path: string): number {
  const segments = path.split("/").map((segment) => decodeSegment(segment).replaceAll("\\", "/"));
  let ahead = "";
  const nested = segments.findIndex((segment) => {
    const authority = segment.replace(/^\/+/, "");
    const lead = ahead + segment.slice(0, segment.length - authority.length);
    ahead += `${segment}/`;
    return (
      /\/\/|[?#]|:\/[^]*@/.test(segment) ||
      PRIVATE_SCHEME.test(segment.replace(/[\t\n\r]/g, "")) ||
      (/:\/+$/.test(lead) && authority.includes("@")) ||
      (lead.endsWith("//") && /:[^]*@/.test(authority))
    );
  });
  if (nested === -1) return -1;
  // The scheme may sit in an earlier segment than the part that gave the URL away.
  const scheme = segments.findIndex((segment) => /:(?:\/|$)/.test(segment));
  return scheme === -1 ? nested : Math.min(scheme, nested);
}

/** The first original path segment to hide, or -1 when the path can be shown. */
function nestedStart(path: string): number {
  const slashes = path.split("/").map((segment) => decodeSegment(segment).replaceAll("\\", "/"));
  const normalized = slashes.map((segment) =>
    segment
      .replace(UTF8_ESCAPE, (escape) => {
        try {
          return decodeURIComponent(escape);
        } catch {
          return escape;
        }
      })
      .replace(/[\p{Cc}\s]/gu, ""),
  );
  const scheme = normalized.findIndex((segment, index) => {
    // The next original path separator can complete a scheme written in its own segment.
    // An empty segment after it is the second slash of `scheme://`.
    const withSeparator =
      index < normalized.length - 1 ? `${segment}/${normalized[index + 1] === "" ? "/" : ""}` : segment;
    return NESTED_SCHEME.test(withSeparator) || PRIVATE_SCHEME.test(segment);
  });
  const authority = nestedAuthorityStart(normalized);
  // A later legacy finding, such as an encoded query, can follow a plain nested URL.
  return scheme === -1 ? authority : authority === -1 ? scheme : Math.min(scheme, authority);
}

const IDENTIFIER =
  /^(?:\d{4,}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9a-f]{16,}|[A-Za-z0-9_-]{24,}|[^@/]+@[^@/]+)$/i;

/** A URL fit to show: origin and path with identifier-like segments as `:id`, and query values withheld. */
export function displayUrl(url: string): string {
  const parts = splitUrl(url);
  if (parts === undefined || !["http", "https"].includes(parts.scheme)) return "(unsupported URL)";
  const host = parts.authority.includes("@")
    ? parts.authority.slice(parts.authority.lastIndexOf("@") + 1)
    : parts.authority;
  const hidePath = privatePath(parts.path);
  const segments = parts.path.split("/");
  const legacy = previouslyWithheldStart(parts.path);
  const additional = hidePath ? -1 : nestedStart(parts.path);
  const nested = legacy === -1 ? additional : additional === -1 ? legacy : Math.min(legacy, additional);
  const shown = (nested === -1 ? segments : segments.slice(0, nested)).map((segment) =>
    IDENTIFIER.test(decodeSegment(segment)) ? ":id" : segment,
  );
  if (nested !== -1) shown.push(":id");
  const path = hidePath ? "/:private" : shown.join("/");
  const keys = queryKeys(parts.query);
  const query =
    keys.length === 0 ? "" : `?${keys.map((key) => `${/^[a-z][a-z0-9_-]{0,23}$/i.test(key) ? key : "…"}=•`).join("&")}`;
  return `${parts.scheme}://${host.toLowerCase()}${path || "/"}${query}`.slice(0, 512);
}

const CAPTURE_ID = /^[a-z0-9]{1,32}$/;
const MOCK_ID = /^[a-z0-9]{1,32}$/;
const oneOf = <T extends string>(values: readonly T[], value: unknown): value is T =>
  typeof value === "string" && (values as readonly string[]).includes(value);

/**
 * The network command in an untrusted value, or undefined when it is malformed. Mock URLs that are
 * not http(s), carry user info or name a credential in the query are refused here.
 */
export function parseNetwork(value: unknown): NetworkCommand | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const command = value as Record<string, unknown>;
  if (command.type !== "network") return undefined;
  switch (command.action) {
    case "mock": {
      const { method, url, status, contentType, body } = command;
      if (!oneOf(MOCK_METHODS, method) || !oneOf(MOCK_CONTENT_TYPES, contentType)) return undefined;
      if (typeof url !== "string" || url.length > MAX_NETWORK_URL || urlRisk(url) !== undefined) return undefined;
      if (typeof status !== "number" || !Number.isInteger(status) || status < 200 || status > 599) return undefined;
      if (typeof body !== "string" || body.length > MAX_MOCK_BODY) return undefined;
      if (method === "HEAD" && body !== "") return undefined;
      return { type: "network", action: "mock", method, url, status, contentType, body };
    }
    case "unmock":
      return typeof command.id === "string" && MOCK_ID.test(command.id)
        ? { type: "network", action: "unmock", id: command.id }
        : undefined;
    case "replay":
      return typeof command.captureId === "string" && CAPTURE_ID.test(command.captureId)
        ? { type: "network", action: "replay", captureId: command.captureId }
        : undefined;
    case "clearMocks":
      return { type: "network", action: "clearMocks" };
    case "clearCaptures":
      return { type: "network", action: "clearCaptures" };
    default:
      return undefined;
  }
}

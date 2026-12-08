/** Where a URL handed to `router.openUrl` came from; middleware reads it from `location.state.source`. */
export type UrlSource =
  | "link"
  | "notification"
  | "shortcut"
  | "widget"
  | "liveActivity"
  | "handoff"
  // search-indexing — begin
  | "search"
  // search-indexing — end
  // links — begin
  | "deepLink"
  // links — end
  | (string & Record<never, never>);

export interface OpenUrlOptions {
  /** Defaults to `'link'`. */
  source?: UrlSource;
}

/** What `linking.getInitialUrl` may resolve to: a URL, or a URL with its source. */
export type InitialUrl = string | { url: string; source?: UrlSource } | null | undefined;

/** `createRouter`'s `linking`: the runtime half of deep linking. */
export interface RouterLinkingOptions {
  /**
   * URL prefixes the app answers, such as `myapp://` or `https://example.com`, in addition to
   * those flyck/plugin derives from its `linking` schemes and domains.
   */
  prefixes?: readonly string[];
  /**
   * Supplies a launch URL the operating system does not, such as a notification tap. On cold
   * start the splash waits for it, up to two seconds, unless the app was opened with a URL.
   */
  getInitialUrl?: () => InitialUrl | Promise<InitialUrl>;
  /** Returns false for URLs that must not route, such as OAuth redirects (`/auth/callback`). */
  filter?: (url: string) => boolean;
}

/**
 * A URL the app was opened with, and what opened it. Shortcuts and Handoff hand over an app
 * href, such as `/notes/42`, rather than a URL.
 */
export interface IncomingUrl {
  url: string;
  source?: UrlSource;
  /** The window the URL arrived for; only that window's router opens it. Undefined for any. */
  windowId?: string;
}

/** The native side of linking: the URL the app was launched with, and URLs that arrive later. */
export interface IncomingUrlSource {
  /** The URL the window was launched with, if any. */
  takeInitialUrl(windowId: string): IncomingUrl | undefined;
  /** Receives every URL the app is opened with while it runs. Returns a function that stops it. */
  subscribe(listener: (incoming: IncomingUrl) => void): () => void;
}

/** The query parameter `widgetUrl` and Live Activities mark their URLs' source with. */
export const SOURCE_PARAM = "flyck-source";
const MARKED_SOURCES: readonly string[] = ["widget", "liveActivity"];

let sourceToken: string | undefined;

/**
 * Installs the per-install secret that widget and Live Activity URLs carry with their source,
 * so a URL from outside the app cannot claim one; flyck/entry reads it from the native
 * module. Without it no marker is honored.
 */
export function setSourceToken(token: string | undefined) {
  sourceToken = token;
}

/** The marker value for `source`, carrying the install's secret. */
export function sourceMarker(source: "widget" | "liveActivity"): string {
  if (sourceToken === undefined) throw new Error("flyck: widget and Live Activity URLs need flyck's native module.");
  return `${source}.${sourceToken}`;
}

/**
 * The URL without the source marker widgets and Live Activities add, and the source it named.
 * A marker counts only when it carries the install's secret; any other is dropped. The rest of
 * the query is kept as it was written.
 */
export function takeSourceMarker(url: string): { url: string; source?: UrlSource } {
  const query = url.indexOf("?");
  if (query === -1) return { url };
  const hash = url.indexOf("#", query);
  const end = hash === -1 ? url.length : hash;
  const pairs = url.slice(query + 1, end).split("&");
  const marker = pairs.find((pair) => pair.startsWith(`${SOURCE_PARAM}=`));
  if (marker === undefined) return { url };
  const rest = pairs.filter((pair) => pair !== marker).join("&");
  const stripped = `${url.slice(0, query)}${rest === "" ? "" : `?${rest}`}${url.slice(end)}`;
  let value: string;
  try {
    value = decodeURIComponent(marker.slice(SOURCE_PARAM.length + 1));
  } catch {
    // A malformed marker can't carry the secret, so it's dropped like any untrusted one.
    return { url: stripped };
  }
  const [source, token] = value.split(".");
  const trusted = sourceToken !== undefined && token === sourceToken && MARKED_SOURCES.includes(source!);
  return trusted ? { url: stripped, source: source! } : { url: stripped };
}

/** How long a cold start waits for `getInitialUrl`. */
export const INITIAL_URL_TIMEOUT_MS = 2000;

let incoming: IncomingUrlSource | undefined;
let appPrefixes: readonly string[] = [];

/**
 * Installs the native incoming-URL source and the prefixes of the plugin's `linking` option;
 * flyck/entry does this before the app's router is created.
 */
export function setIncomingUrlSource(source: IncomingUrlSource | undefined, prefixes: readonly string[] = []) {
  incoming = source;
  appPrefixes = prefixes;
}

export const incomingUrlSource = () => incoming;
export const pluginPrefixes = () => appPrefixes;

/** The prefixes flyck/plugin's `linking` schemes and domains answer. */
export function linkingPrefixes(config: { schemes?: readonly string[]; domains?: readonly string[] }): string[] {
  return [
    ...(config.schemes ?? []).map((scheme) => `${scheme}://`),
    ...(config.domains ?? []).map((domain) => `https://${domain}`),
  ];
}

/**
 * The app path of a URL under one of `prefixes`, or undefined when no prefix matches. A prefix
 * matches only on a boundary, so `https://example.com` does not match `https://example.com.evil`.
 */
export function stripPrefix(url: string, prefixes: readonly string[]): string | undefined {
  for (const prefix of prefixes) {
    if (prefix === "" || url.length < prefix.length) continue;
    if (url.slice(0, prefix.length).toLowerCase() !== prefix.toLowerCase()) continue;
    const rest = url.slice(prefix.length);
    if (!prefix.endsWith("/") && rest !== "" && !/^[/?#]/.test(rest)) continue;
    return rest.startsWith("/") ? rest : `/${rest}`;
  }
  return undefined;
}

/** Resolves to the launch URL `getInitialUrl` gives within the timeout, else undefined. */
export async function initialUrlWithin(
  getInitialUrl: () => InitialUrl | Promise<InitialUrl>,
  timeoutMs = INITIAL_URL_TIMEOUT_MS,
): Promise<{ url: string; source?: UrlSource } | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<undefined>((resolve) => {
    timer = setTimeout(() => resolve(undefined), timeoutMs);
  });
  try {
    const result = await Promise.race([Promise.resolve().then(getInitialUrl), timeout]);
    if (result === null || result === undefined) return undefined;
    return typeof result === "string" ? { url: result } : result;
  } catch (error) {
    if (process.env.NODE_ENV !== "production") console.warn("flyck: linking.getInitialUrl failed.", error);
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { injectRegistration } from "flyck/plugin";
import type { Plugin } from "rolldown";
import { DEFAULT_DEVTOOLS_PORT } from "../port";
import { parsePanelMessage, type ServerMessage } from "../protocol";
import { currentCatalog, subscribeCatalog } from "./catalog";
// perf — begin
import { panelSample, PERF_MAX_BATCH } from "../perf";
// perf — end
// notifications-routing — begin
import { parseTestPush, sendTestPush } from "./push";
// notifications-routing — end

export interface DevtoolsPluginContext {
  root: string;
  platform: string | undefined;
  mode: "development" | "production";
}

export interface DevtoolsPluginOptions {
  /** The port of the devtools server. Defaults to 8790. */
  port?: number;
}

const BASE = "/__flyck";
const MAX_WINDOWS = 64;
const MAX_MESSAGE_BYTES = 1024 * 1024;
const HOST = "127.0.0.1";
/** Where the plugin writes the session's panel link, readable only by the current user. */
export const PANEL_LINK_FILE = ".flyck/devtools-url";
const TOKEN_HEADER = "x-flyck-devtools-token";

/** A fresh secret for one dev-server run: 256 random bits. */
export function createSessionToken(): string {
  return randomBytes(32).toString("base64url");
}

const sessionTokens = new Map<number, string>();

/**
 * One token per port for this process. The dev server builds each platform separately and only
 * the first build hosts the bus, so every build on that port must hand its app the same token.
 */
function sessionTokenFor(port: number): string {
  let token = sessionTokens.get(port);
  if (token === undefined) {
    token = createSessionToken();
    sessionTokens.set(port, token);
  }
  return token;
}

/** Compares in constant time; hashing first keeps the length of the secret out of the timing too. */
function tokenMatches(expected: string, given: string | null): boolean {
  if (given === null) return false;
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(expected), digest(given));
}

function writePanelLink(root: string, url: string) {
  const directory = join(root, ".flyck");
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  writeFileSync(join(directory, ".gitignore"), "*\n");
  const file = join(root, PANEL_LINK_FILE);
  writeFileSync(file, `${url}\n`, { mode: 0o600 });
  chmodSync(file, 0o600);
}

// The bundler runs under Bun; these are the parts of its API the server uses.
interface BusSocket {
  data: { role: string; windowIds?: Set<string> };
  send(message: string): void;
}
interface BunServer {
  upgrade(request: Request, options: { data: BusSocket["data"] }): boolean;
  stop(closeActiveConnections?: boolean): Promise<void>;
}
type BusServer = BunServer & { unsubscribeCatalog: () => void };
interface BunRuntime {
  serve(options: {
    hostname: string;
    port: number;
    fetch(request: Request, server: BunServer): Promise<Response | undefined>;
    websocket: {
      open(socket: BusSocket): void;
      message(socket: BusSocket, message: string | Uint8Array): void;
      close(socket: BusSocket): void;
      maxPayloadLength?: number;
    };
  }): BunServer;
  build(options: { entrypoints: string[]; target: "browser" }): Promise<{
    success: boolean;
    logs: unknown[];
    outputs: { text(): Promise<string> }[];
  }>;
  resolveSync(specifier: string, from: string): string;
}

const page = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>flyck devtools</title>
  </head>
  <body style="margin:0;background:#111;color:#eee;font-family:system-ui,sans-serif">
    <script type="module" src="${BASE}/panel/main.js"></script>
  </body>
</html>`;

function startServer(bun: BunRuntime, port: number, root: string, token: string): BusServer {
  const panels = new Set<BusSocket>();
  const apps = new Set<BusSocket>();
  const latest = new Map<string, string>();
  // The first app connection that registers a window owns it until it disconnects.
  const owners = new Map<string, BusSocket>();
  const allowedOrigins = new Set([`http://${HOST}:${port}`, `http://localhost:${port}`]);
  let panelScript: Promise<string> | undefined;

  function buildPanel() {
    const entry = bun.resolveSync("@flyck/devtools/devtools-panel", import.meta.dirname);
    return bun.build({ entrypoints: [entry], target: "browser" }).then(async (result) => {
      if (!result.success) throw new AggregateError(result.logs, "The devtools panel failed to build.");
      return result.outputs[0]!.text();
    });
  }

  // TanStack's devtools UI loads its fonts from `../assets/<file>` next to its own module. Bun inlines
  // that module into the panel bundle, served from `${BASE}/panel/`, so the fonts are asked for at
  // `${BASE}/assets/<file>` and come from the package's own assets folder.
  const fontTypes: Record<string, string> = { ".ttf": "font/ttf", ".woff2": "font/woff2" };
  let fontFolder: string | undefined;
  async function serveFont(file: string) {
    const type = fontTypes[file.slice(file.lastIndexOf("."))];
    if (type === undefined || !/^[\w.-]+$/.test(file)) return new Response("Not found", { status: 404 });
    try {
      fontFolder ??= join(dirname(bun.resolveSync("@tanstack/devtools", import.meta.dirname)), "assets");
      const body = await readFile(join(fontFolder, file));
      return new Response(body, { headers: { "content-type": type, "cache-control": "max-age=86400" } });
    } catch {
      return new Response("Not found", { status: 404 });
    }
  }

  // The app socket lives longer than the browser. Release temporary mocks and
  // query results as soon as the last authenticated panel leaves.
  let session = 0;
  const presence = () => JSON.stringify({ type: "panels", connected: panels.size > 0, session });
  function notifyPanelsConnected() {
    if (panels.size) session++;
    else
      for (const [id, text] of latest) {
        const cached = JSON.parse(text);
        delete cached.snapshot.network;
        delete cached.snapshot.database;
        latest.set(id, JSON.stringify(cached));
      }
    const message = presence();
    for (const app of apps) app.send(message);
  }

  function broadcast(message: string) {
    for (const panel of panels) panel.send(message);
  }

  const catalogMessage = () => JSON.stringify({ type: "catalog", catalog: currentCatalog() } satisfies ServerMessage);
  const unsubscribeCatalog = subscribeCatalog(() => {
    const message = catalogMessage();
    broadcast(message);
    for (const app of apps) app.send(message);
  });

  /** Hands a well-formed panel command to the app connection that owns its window. */
  function forward(raw: string) {
    const message = parsePanelMessage(raw);
    if (message === undefined) return;
    for (const app of apps) {
      if (app.data.windowIds?.has(message.windowId) === true) app.send(JSON.stringify(message));
    }
  }

  const server = bun.serve({
    hostname: HOST,
    port,
    async fetch(request, server) {
      const { pathname, searchParams } = new URL(request.url);
      if (pathname === BASE || pathname === `${BASE}/`) {
        return new Response(page, { headers: { "content-type": "text/html; charset=utf-8" } });
      }
      if (pathname.startsWith(`${BASE}/assets/`)) return serveFont(pathname.slice(`${BASE}/assets/`.length));
      if (pathname === `${BASE}/panel/main.js`) {
        panelScript ??= buildPanel();
        try {
          return new Response(await panelScript, { headers: { "content-type": "text/javascript; charset=utf-8" } });
        } catch (error) {
          panelScript = undefined;
          console.error("flyck devtools panel failed to build:", error);
          return new Response("The devtools panel failed to build; see the dev server output.", { status: 500 });
        }
      }
      // notifications-routing — begin
      if (pathname === `${BASE}/push` && request.method === "POST") {
        // Runs simctl or adb, so only the panel page, on this server's origin, may ask.
        const origin = request.headers.get("origin");
        if (origin === null || !allowedOrigins.has(origin)) return new Response("Forbidden", { status: 403 });
        if (!tokenMatches(token, request.headers.get(TOKEN_HEADER))) return new Response("Forbidden", { status: 403 });
        const raw = await request.text();
        if (raw.length > MAX_MESSAGE_BYTES) return new Response("Too large", { status: 413 });
        let push;
        try {
          push = parseTestPush(JSON.parse(raw));
        } catch {
          push = undefined;
        }
        if (push === undefined) return new Response("Expected a test push", { status: 400 });
        return Response.json(await sendTestPush(root, push));
      }
      // notifications-routing — end
      if (pathname === `${BASE}/bus`) {
        const origin = request.headers.get("origin");
        if (origin !== null && !allowedOrigins.has(origin)) return new Response("Forbidden", { status: 403 });
        // Refused before the upgrade, so a caller without this run's token never sees a message.
        if (!tokenMatches(token, searchParams.get("token"))) return new Response("Forbidden", { status: 403 });
        const role = searchParams.get("role") === "app" ? "app" : "panel";
        if (server.upgrade(request, { data: { role } })) return undefined;
        return new Response("Expected a WebSocket", { status: 400 });
      }
      return new Response("Not found", { status: 404 });
    },
    websocket: {
      maxPayloadLength: MAX_MESSAGE_BYTES,
      open(socket) {
        if (socket.data.role !== "panel") {
          apps.add(socket);
          socket.send(catalogMessage());
          if (panels.size) socket.send(presence());
          return;
        }
        panels.add(socket);
        if (panels.size === 1) notifyPanelsConnected();
        socket.send(catalogMessage());
        for (const message of latest.values()) socket.send(message);
      },
      message(socket, raw) {
        const message = typeof raw === "string" ? raw : new TextDecoder().decode(raw);
        if (socket.data.role !== "app") return forward(message);
        let parsed: {
          type?: unknown;
          windowId?: unknown;
          session?: unknown;
          snapshot?: { windowId?: unknown; network?: unknown; database?: unknown };
        };
        try {
          parsed = JSON.parse(message) as typeof parsed;
        } catch {
          return;
        }
        // Timeline, telemetry and feature-instrumentation messages pass through for windows this connection already published.
        // telemetry-adapters — begin
        // perf — begin
        // A profiling batch is relayed like a timeline event, but only in the client's bounded size.
        if (parsed.type === "perf") {
          const { samples, dropped } = parsed as { samples?: unknown; dropped?: unknown };
          if (!Array.isArray(samples) || samples.length > PERF_MAX_BATCH) return;
          if (typeof dropped !== "number" || !Number.isSafeInteger(dropped) || dropped < 0) return;
          if (typeof parsed.windowId !== "string" || !socket.data.windowIds?.has(parsed.windowId)) return;
          const clean = samples.map(panelSample);
          if (clean.includes(undefined)) return;
          broadcast(JSON.stringify({ type: "perf", windowId: parsed.windowId, samples: clean, dropped }));
          return;
        }
        // perf — end
        if (parsed.type === "event" || parsed.type === "telemetry" || parsed.type === "instrumentation") {
          // telemetry-adapters — end
          if (typeof parsed.windowId === "string" && socket.data.windowIds?.has(parsed.windowId) === true)
            broadcast(message);
          return;
        }
        const windowId = parsed.snapshot?.windowId;
        if (parsed.type !== "snapshot" || typeof windowId !== "string") return;
        // An app has a few windows; cap what one connection can make the server keep.
        const owner = owners.get(windowId);
        if (owner !== undefined && owner !== socket) return;
        const windows = (socket.data.windowIds ??= new Set());
        if (!windows.has(windowId) && (windows.size >= MAX_WINDOWS || latest.size >= MAX_WINDOWS)) return;
        windows.add(windowId);
        owners.set(windowId, socket);
        // Never replay a previous browser session's previews. In-flight app
        // snapshots can arrive even after a new browser has connected.
        if (
          parsed.snapshot &&
          (parsed.snapshot.network !== undefined || parsed.snapshot.database !== undefined) &&
          (!panels.size || parsed.session !== session)
        ) {
          delete parsed.snapshot.network;
          delete parsed.snapshot.database;
          const clean = JSON.stringify(parsed);
          latest.set(windowId, clean);
          broadcast(clean);
        } else {
          latest.set(windowId, message);
          broadcast(message);
        }
      },
      close(socket) {
        if (panels.delete(socket) && !panels.size) notifyPanelsConnected();
        apps.delete(socket);
        if (socket.data.role !== "app") return;
        for (const windowId of socket.data.windowIds ?? []) {
          if (owners.get(windowId) !== socket) continue;
          owners.delete(windowId);
          latest.delete(windowId);
          broadcast(JSON.stringify({ type: "closed", windowId }));
        }
      },
    },
  });
  return Object.assign(server, { unsubscribeCatalog });
}

/**
 * In development, serves the devtools bus and panel at `http://localhost:<port>/__flyck`
 * for as long as the dev server runs. Release builds get a plugin that does nothing.
 *
 * Each run makes a new session token. The app receives it in its development bundle, next to
 * the port; the panel receives it in the link written to `.flyck/devtools-url`. The server
 * refuses any bus connection or test push without it.
 */
export function devtoolsPlugin(context: DevtoolsPluginContext, options: DevtoolsPluginOptions): Plugin {
  const name = "flyck:devtools";
  if (context.mode !== "development") return { name };
  const port = options.port ?? DEFAULT_DEVTOOLS_PORT;
  const token = sessionTokenFor(port);
  let server: BusServer | undefined;
  const stopOnExit = () => void server?.stop(true);

  async function stop() {
    process.off("exit", stopOnExit);
    const running = server;
    server = undefined;
    running?.unsubscribeCatalog();
    await running?.stop(true);
  }

  return {
    name,
    // Tells the app-side client where the bus is; without it the client stays off.
    options(input) {
      const transform = (input.transform ??= {});
      transform.define = {
        ...transform.define,
        __FLYCK_DEVTOOLS_PORT__: String(port),
        __FLYCK_DEVTOOLS_TOKEN__: JSON.stringify(token),
      };
    },
    async buildStart() {
      if (server !== undefined) return;
      const bun = (globalThis as { Bun?: BunRuntime }).Bun;
      if (bun === undefined) throw new Error("The flyck devtools server needs the Bun runtime.");
      try {
        server = startServer(bun, port, context.root, token);
      } catch (error) {
        // Another build, such as the running dev server, already hosts the panel on this port.
        this.warn(`flyck devtools not started on port ${port}: ${(error as Error).message}`);
        return;
      }
      process.on("exit", stopOnExit);
      writePanelLink(context.root, `http://localhost:${port}/__flyck?token=${token}`);
      // The link carries the secret, so the log names only the file.
      console.log(`flyck devtools: open the link in ${PANEL_LINK_FILE}`);
    },
    async closeBundle() {
      if (!this.meta.watchMode) await stop();
    },
    closeWatcher: stop,
  };
}

export default function devtools(context: DevtoolsPluginContext, input: unknown = {}) {
  const options = input as DevtoolsPluginOptions;
  // Release bundles get neither the registration nor the client it pulls in.
  if (context.mode !== "development") return [devtoolsPlugin(context, options)];
  return [injectRegistration(context, "@flyck/devtools"), devtoolsPlugin(context, options)];
}

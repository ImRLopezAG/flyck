import type { Plugin } from "rolldown";
import { DEFAULT_DEVTOOLS_PORT } from "../../devtools/port";

export interface DevtoolsPluginContext {
  root: string;
  platform: string | undefined;
  mode: "development" | "production";
}

export interface DevtoolsPluginOptions {
  /** The port of the devtools server. Defaults to 8790. */
  port?: number;
}

const BASE = "/__nitro-router";
const MAX_WINDOWS = 64;
const MAX_MESSAGE_BYTES = 1024 * 1024;
const HOST = "127.0.0.1";

// The bundler runs under Bun; these are the parts of its API the server uses.
interface BusSocket {
  data: { role: string; windowIds?: Set<string> };
  send(message: string): void;
}
interface BunServer {
  upgrade(request: Request, options: { data: BusSocket["data"] }): boolean;
  stop(closeActiveConnections?: boolean): Promise<void>;
}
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
    <title>nitro-router devtools</title>
  </head>
  <body style="margin:0;background:#111;color:#eee;font-family:system-ui,sans-serif">
    <script type="module" src="${BASE}/panel.js"></script>
  </body>
</html>`;

function startServer(bun: BunRuntime, port: number) {
  const panels = new Set<BusSocket>();
  const latest = new Map<string, string>();
  const allowedOrigins = new Set([`http://${HOST}:${port}`, `http://localhost:${port}`]);
  let panelScript: Promise<string> | undefined;

  function buildPanel() {
    const entry = bun.resolveSync("nitro-router/devtools-panel", import.meta.dirname);
    return bun.build({ entrypoints: [entry], target: "browser" }).then(async (result) => {
      if (!result.success) throw new AggregateError(result.logs, "The devtools panel failed to build.");
      return result.outputs[0]!.text();
    });
  }

  function broadcast(message: string) {
    for (const panel of panels) panel.send(message);
  }

  return bun.serve({
    hostname: HOST,
    port,
    async fetch(request, server) {
      const { pathname, searchParams } = new URL(request.url);
      if (pathname === BASE || pathname === `${BASE}/`) {
        return new Response(page, { headers: { "content-type": "text/html; charset=utf-8" } });
      }
      if (pathname === `${BASE}/panel.js`) {
        panelScript ??= buildPanel();
        try {
          return new Response(await panelScript, { headers: { "content-type": "text/javascript; charset=utf-8" } });
        } catch (error) {
          panelScript = undefined;
          console.error("nitro-router devtools panel failed to build:", error);
          return new Response("The devtools panel failed to build; see the dev server output.", { status: 500 });
        }
      }
      if (pathname === `${BASE}/bus`) {
        const origin = request.headers.get("origin");
        if (origin !== null && !allowedOrigins.has(origin)) return new Response("Forbidden", { status: 403 });
        const role = searchParams.get("role") === "app" ? "app" : "panel";
        if (server.upgrade(request, { data: { role } })) return undefined;
        return new Response("Expected a WebSocket", { status: 400 });
      }
      return new Response("Not found", { status: 404 });
    },
    websocket: {
      maxPayloadLength: MAX_MESSAGE_BYTES,
      open(socket) {
        if (socket.data.role !== "panel") return;
        panels.add(socket);
        for (const message of latest.values()) socket.send(message);
      },
      message(socket, raw) {
        if (socket.data.role !== "app") return;
        const message = typeof raw === "string" ? raw : new TextDecoder().decode(raw);
        let windowId: unknown;
        try {
          windowId = (JSON.parse(message) as { snapshot?: { windowId?: unknown } }).snapshot?.windowId;
        } catch {
          return;
        }
        if (typeof windowId !== "string") return;
        // An app has a few windows; cap what one connection can make the server keep.
        const windows = (socket.data.windowIds ??= new Set());
        if (!windows.has(windowId) && (windows.size >= MAX_WINDOWS || latest.size >= MAX_WINDOWS)) return;
        windows.add(windowId);
        latest.set(windowId, message);
        broadcast(message);
      },
      close(socket) {
        panels.delete(socket);
        if (socket.data.role !== "app") return;
        for (const windowId of socket.data.windowIds ?? []) {
          latest.delete(windowId);
          broadcast(JSON.stringify({ type: "closed", windowId }));
        }
      },
    },
  });
}

/**
 * In development, serves the devtools bus and panel at `http://localhost:<port>/__nitro-router`
 * for as long as the dev server runs. Release builds get a plugin that does nothing.
 */
export function devtoolsPlugin(context: DevtoolsPluginContext, options: DevtoolsPluginOptions): Plugin {
  const name = "nitro-router:devtools";
  if (context.mode !== "development") return { name };
  const port = options.port ?? DEFAULT_DEVTOOLS_PORT;
  let server: BunServer | undefined;
  const stopOnExit = () => void server?.stop(true);

  async function stop() {
    process.off("exit", stopOnExit);
    const running = server;
    server = undefined;
    await running?.stop(true);
  }

  return {
    name,
    // Tells the app-side client where the bus is; without it the client stays off.
    options(input) {
      const transform = (input.transform ??= {});
      transform.define = { ...transform.define, __NITRO_ROUTER_DEVTOOLS_PORT__: String(port) };
    },
    async buildStart() {
      if (server !== undefined) return;
      const bun = (globalThis as { Bun?: BunRuntime }).Bun;
      if (bun === undefined) throw new Error("The nitro-router devtools server needs the Bun runtime.");
      try {
        server = startServer(bun, port);
      } catch (error) {
        // Another build, such as the running dev server, already hosts the panel on this port.
        this.warn(`nitro-router devtools not started on port ${port}: ${(error as Error).message}`);
        return;
      }
      process.on("exit", stopOnExit);
    },
    async closeBundle() {
      if (!this.meta.watchMode) await stop();
    },
    closeWatcher: stop,
  };
}

import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { once } from "node:events";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import devtools, { devtoolsPlugin } from "./index";

const fixture = join(import.meta.dirname, "__fixtures__/serve.ts");
const port = 18790 + Math.floor(Math.random() * 1000);
const base = `http://127.0.0.1:${port}/__flyck`;
let server: ChildProcessWithoutNullStreams;
let output = "";
// The fixture runs in its own folder, where the plugin writes the session's panel link.
const root = mkdtempSync(join(tmpdir(), "flyck-devtools-"));
let token = "";

function waitFor(text: string) {
  return new Promise<void>((resolve) => {
    const check = () => {
      if (!output.includes(text)) return;
      server.stdout.off("data", check);
      resolve();
    };
    server.stdout.on("data", check);
    check();
  });
}

function connect(role: string, headers?: Record<string, string>, session: string | null = token) {
  const query = session === null ? "" : `&token=${encodeURIComponent(session)}`;
  const socket = new WebSocket(`ws://127.0.0.1:${port}/__flyck/bus?role=${role}${query}`, { headers } as never);
  const messages: { type?: string }[] = [];
  const catalogs: unknown[] = [];
  const presence: boolean[] = [];
  let sessionId: number | undefined;
  socket.addEventListener("message", (event) => {
    const message = JSON.parse(String(event.data)) as { type?: string; catalog?: unknown };
    if (message.type === "catalog") catalogs.push(message.catalog);
    else if (message.type === "panels") {
      presence.push((message as { connected: boolean }).connected);
      sessionId = (message as { session: number }).session;
    } else messages.push(message);
  });
  return {
    socket,
    messages,
    catalogs,
    presence,
    get sessionId() {
      return sessionId;
    },
    opened: once(socket as never, "open"),
  };
}

async function until(condition: () => boolean) {
  for (let attempt = 0; attempt < 100 && !condition(); attempt++)
    await new Promise<void>((r) => setTimeout(() => r(), 20));
  expect(condition()).toBe(true);
}

const snapshot = (windowId: string) => ({
  type: "snapshot",
  snapshot: {
    windowId,
    layout: { kind: "stack", outlet: "a" },
    focused: "a",
    outlets: {},
    expected: {},
    actual: undefined,
  },
});

describe("devtools server", () => {
  beforeAll(async () => {
    server = spawn("bun", [fixture, String(port)], { cwd: root });
    server.stdout.on("data", (chunk) => (output += chunk));
    server.stderr.on("data", (chunk) => (output += chunk));
    await waitFor("ready");
    const link = new URL(readFileSync(join(root, ".flyck/devtools-url"), "utf8").trim());
    token = link.searchParams.get("token") ?? "";
  });
  afterAll(() => {
    server.kill();
    rmSync(root, { recursive: true, force: true });
  });

  async function refused(socket: WebSocket) {
    const [result] = await Promise.race([
      once(socket as never, "open").then(() => ["open"]),
      once(socket as never, "error").then(() => ["error"]),
      once(socket as never, "close").then(() => ["close"]),
    ]);
    return result !== "open";
  }

  it("writes a private panel link with a fresh session token, and logs no token", () => {
    expect(token).toMatch(/^[A-Za-z0-9_-]{22,}$/);
    expect(statSync(join(root, ".flyck/devtools-url")).mode & 0o077).toBe(0);
    expect(output).not.toContain(token);
  });

  it("refuses a bus connection without the token", async () => {
    expect(await refused(connect("app", undefined, null).socket)).toBe(true);
    expect(await refused(connect("panel", undefined, null).socket)).toBe(true);
  });

  it("refuses a bus connection with the wrong token", async () => {
    expect(await refused(connect("app", undefined, "wrong").socket)).toBe(true);
    expect(await refused(connect("panel", undefined, `${token.slice(0, -1)}x`).socket)).toBe(true);
  });

  it("a panel without the token gets no snapshot", async () => {
    const app = connect("app");
    await app.opened;
    app.socket.send(JSON.stringify(snapshot("guarded")));
    const panel = connect("panel");
    await panel.opened;
    await until(() => panel.messages.length === 1);
    const intruder = connect("panel", undefined, null);
    const received: unknown[] = [];
    intruder.socket.addEventListener("message", (event) => received.push(event.data));
    expect(await refused(intruder.socket)).toBe(true);
    expect(received).toEqual([]);
    app.socket.close();
    panel.socket.close();
  });

  it("serves the panel and the fonts its bundle asks for, relative to the bundle", async () => {
    const page = await (await fetch(base)).text();
    const script = new URL(/<script type="module" src="([^"]+)"/.exec(page)![1]!, base);
    const response = await fetch(script);
    expect(response.status).toBe(200);
    const bundle = await response.text();
    const fonts = [...bundle.matchAll(/new URL\("([^"]+\.(?:ttf|woff2))", import\.meta\.url\)/g)].map(
      (match) => new URL(match[1]!, script),
    );
    expect(fonts.length).toBeGreaterThan(0);
    for (const font of fonts) {
      const reply = await fetch(font);
      expect(reply.status, font.pathname).toBe(200);
      expect(reply.headers.get("content-type")).toMatch(/^font\//);
    }
    expect((await fetch(`${base}/assets/..%2F..%2Fpackage.json`)).status).toBe(404);
    expect((await fetch(`${base}/assets/index.js`)).status).toBe(404);
  }, 30_000);

  it("accepts the right token", async () => {
    const app = connect("app");
    await app.opened;
    expect(app.socket.readyState).toBe(WebSocket.OPEN);
    app.socket.close();
  });

  it("keeps a window with the app that registered it until that app disconnects", async () => {
    const panel = connect("panel");
    await panel.opened;
    const owner = connect("app");
    await owner.opened;
    owner.socket.send(JSON.stringify(snapshot("owned")));
    await until(() => panel.messages.length === 1);

    const thief = connect("app");
    await thief.opened;
    const forged = { ...snapshot("owned"), snapshot: { ...snapshot("owned").snapshot, focused: "forged" } };
    thief.socket.send(JSON.stringify(forged));
    thief.socket.send(JSON.stringify({ type: "event", windowId: "owned", event: { at: 1, kind: "push" } }));
    // A command for the window still reaches only its owner.
    const command = {
      type: "command",
      windowId: "owned",
      command: { type: "openUrl", url: "myapp://x", source: "notification" },
    };
    panel.socket.send(JSON.stringify(command));
    await until(() => owner.messages.length === 1);
    expect(thief.messages).toEqual([]);
    expect(panel.messages).toEqual([snapshot("owned")]);
    const late = connect("panel");
    await late.opened;
    await until(() => late.messages.length === 1);
    expect(late.messages[0]).toEqual(snapshot("owned"));

    // Once the owner leaves, a reconnecting app registers the window again.
    owner.socket.close();
    await until(() => panel.messages.length === 2);
    thief.socket.close();
    const again = connect("app");
    await again.opened;
    again.socket.send(JSON.stringify(snapshot("owned")));
    await until(() => panel.messages.length === 3);
    expect(panel.messages[2]).toEqual(snapshot("owned"));
    again.socket.close();
    panel.socket.close();
    late.socket.close();
  });

  // notifications-routing — begin
  it("sends a test push only for a well-formed request from the panel's own origin", async () => {
    const post = (body: string, origin?: string, session: string | null = token) =>
      fetch(`${base}/push`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(origin === undefined ? {} : { origin }),
          ...(session === null ? {} : { "x-flyck-devtools-token": session }),
        },
        body,
      });
    const push = JSON.stringify({ platform: "ios", title: "Hi", url: "myapp://notes/42" });
    expect((await post(push)).status).toBe(403);
    expect((await post(push, "https://evil.example")).status).toBe(403);
    const origin = `http://127.0.0.1:${port}`;
    expect((await post(push, origin, null)).status).toBe(403);
    expect((await post(push, origin, "wrong")).status).toBe(403);
    expect((await post("not json", origin)).status).toBe(400);
    expect((await post(JSON.stringify({ platform: "web", title: "Hi" }), origin)).status).toBe(400);
    // The fixture runs in a folder without an Xcode project, so nothing is sent.
    const response = await post(push, origin);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: false, message: expect.stringContaining("bundle id") });
  });
  // notifications-routing — end

  it("forwards app snapshots to panels, replays the latest to a new panel, and reports a closed window", async () => {
    const early = connect("panel");
    await early.opened;
    const app = connect("app");
    await app.opened;
    app.socket.send(JSON.stringify(snapshot("main")));
    await until(() => early.messages.length === 1);
    expect(early.messages[0]).toEqual(snapshot("main"));

    const late = connect("panel");
    await late.opened;
    await until(() => late.messages.length === 1);
    expect(late.messages[0]).toEqual(snapshot("main"));

    app.socket.close();
    await until(() => early.messages.length === 2);
    expect(early.messages[1]).toEqual({ type: "closed", windowId: "main" });
    early.socket.close();
    late.socket.close();
  });

  it("keeps tools connected until the last panel leaves, including when the app joins late", async () => {
    const first = connect("panel");
    await first.opened;
    const app = connect("app");
    await app.opened;
    await until(() => app.presence.length === 1);
    const previous = {
      ...snapshot("cached"),
      session: app.sessionId,
      snapshot: { ...snapshot("cached").snapshot, database: { preview: "private" }, network: { mocks: [] } },
    };
    app.socket.send(JSON.stringify(previous));
    await until(() => first.messages.length === 1);
    expect(first.messages[0]).toEqual(JSON.parse(JSON.stringify(previous)));
    const second = connect("panel");
    await second.opened;
    first.socket.close();
    await once(first.socket as never, "close");
    second.socket.close();
    await until(() => app.presence.length === 2);
    expect(app.presence).toEqual([true, false]);
    const reopened = connect("panel");
    await reopened.opened;
    await until(() => app.presence.length === 3);
    expect(app.presence.at(-1)).toBe(true);
    app.socket.send(JSON.stringify(previous));
    await until(() => reopened.messages.length === 2);
    for (const message of reopened.messages) {
      expect(message).toMatchObject({ snapshot: { windowId: "cached" } });
      expect(JSON.stringify(message)).not.toMatch(/database|network|private/);
    }
    reopened.socket.close();
    app.socket.close();
  });

  it("hands a panel command to the app that owns the window, and drops a malformed one", async () => {
    const app = connect("app");
    await app.opened;
    const other = connect("app");
    await other.opened;
    app.socket.send(JSON.stringify(snapshot("main")));
    other.socket.send(JSON.stringify(snapshot("second")));
    const panel = connect("panel");
    await panel.opened;
    await until(() => panel.messages.length === 2);
    const command = {
      type: "command",
      windowId: "main",
      command: { type: "openUrl", url: "myapp://inbox", source: "notification" },
    };
    panel.socket.send(JSON.stringify({ type: "command", windowId: "main", command: { type: "eval", code: "1" } }));
    panel.socket.send("not json");
    panel.socket.send(JSON.stringify(command));
    await until(() => app.messages.length === 1);
    expect(app.messages).toEqual([command]);
    expect(other.messages).toEqual([]);
    app.socket.close();
    other.socket.close();
    panel.socket.close();
  });

  it("forwards only typed inspection actions and strips arbitrary replay options and SQL", async () => {
    const app = connect("app");
    const panel = connect("panel");
    await Promise.all([app.opened, panel.opened]);
    app.socket.send(JSON.stringify(snapshot("tools")));
    await until(() => panel.messages.length === 1);
    const send = (command: object) =>
      panel.socket.send(JSON.stringify({ type: "command", windowId: "tools", command }));
    send({ type: "network", action: "replay", url: "https://example.invalid" });
    send({ type: "database", action: "query", sql: "DELETE FROM notes" });
    const replay = { type: "network", action: "replay", captureId: "r1" };
    const preview = { type: "database", action: "preview", database: "db-1", table: "notes", offset: 0 };
    send({ ...replay, url: "https://example.invalid", headers: { authorization: "test" } });
    send({ ...preview, sql: "DELETE FROM notes" });
    await until(() => app.messages.length === 2);
    expect(app.messages).toEqual([replay, preview].map((command) => ({ type: "command", windowId: "tools", command })));
    app.socket.close();
    panel.socket.close();
  });

  it("passes an app's Timeline events to panels only for the windows it published", async () => {
    const panel = connect("panel");
    await panel.opened;
    const app = connect("app");
    await app.opened;
    app.socket.send(JSON.stringify(snapshot("main")));
    const event = {
      at: 1,
      kind: "redirect",
      from: "/",
      to: "/login",
      source: undefined,
      durationMs: 21,
      middleware: [{ durationMs: 20, outcome: "redirect" }],
    };
    app.socket.send(JSON.stringify({ type: "event", windowId: "other", event }));
    app.socket.send(JSON.stringify({ type: "event", windowId: "main", event }));
    await until(() => panel.messages.length === 2);
    expect(panel.messages[1]).toEqual({ type: "event", windowId: "main", event: JSON.parse(JSON.stringify(event)) });
    app.socket.close();
    panel.socket.close();
  });

  // perf — begin
  it("passes bounded profiling batches to panels only for the windows the app published", async () => {
    const panel = connect("panel");
    await panel.opened;
    const app = connect("app");
    await app.opened;
    app.socket.send(JSON.stringify(snapshot("main")));
    const sample = {
      id: 1,
      at: 1,
      kind: "query",
      source: "js",
      operation: "run",
      outcome: "ok",
      durationMs: 2,
      waitMs: 0,
    };
    app.socket.send(JSON.stringify({ type: "perf", windowId: "other", samples: [sample], dropped: 0 }));
    app.socket.send(JSON.stringify({ type: "perf", windowId: "main", samples: Array(101).fill(sample), dropped: 0 }));
    app.socket.send(JSON.stringify({ type: "perf", windowId: "main", samples: "not a list", dropped: 0 }));
    app.socket.send(JSON.stringify({ type: "perf", windowId: "main", samples: [null], dropped: 0 }));
    app.socket.send(
      JSON.stringify({ type: "perf", windowId: "main", samples: [{ ...sample, sql: "secret" }], dropped: 3 }),
    );
    await until(() => panel.messages.length === 2);
    expect(panel.messages[1]).toEqual({
      type: "perf",
      windowId: "main",
      samples: [{ id: 1, at: 1, source: "js", kind: "query", durationMs: 2, outcome: "ok" }],
      dropped: 3,
    });
    app.socket.close();
    panel.socket.close();
  });

  it("relays native display and process memory samples as numbers with closed labels", async () => {
    const panel = connect("panel");
    await panel.opened;
    const app = connect("app");
    await app.opened;
    app.socket.send(JSON.stringify(snapshot("main")));
    const frames = {
      id: 2,
      at: 2,
      kind: "frames",
      source: "native",
      windowMs: 1000,
      intervals: 60,
      expectedIntervalMs: 16.67,
      meanIntervalMs: 17,
      maxIntervalMs: 40,
      lateIntervals: 1,
    };
    const memory = { id: 3, at: 3, kind: "memory", source: "native", metric: "physFootprint", bytes: 1024 };
    // One malformed native sample rejects its whole batch.
    app.socket.send(
      JSON.stringify({ type: "perf", windowId: "main", samples: [frames, { ...memory, metric: "dirty" }], dropped: 0 }),
    );
    app.socket.send(
      JSON.stringify({ type: "perf", windowId: "main", samples: [{ ...frames, device: "x" }, memory], dropped: 0 }),
    );
    await until(() => panel.messages.length === 2);
    expect(panel.messages[1]).toEqual({
      type: "perf",
      windowId: "main",
      samples: [
        {
          id: 2,
          at: 2,
          kind: "frames",
          source: "native",
          intervals: 60,
          lateIntervals: 1,
          expectedIntervalMs: 16.67,
          meanIntervalMs: 17,
          maxIntervalMs: 40,
        },
        memory,
      ],
      dropped: 0,
    });
    app.socket.close();
    panel.socket.close();
  });
  // perf — end

  it("passes feature instrumentation to panels only for the windows the app published", async () => {
    const panel = connect("panel");
    await panel.opened;
    const app = connect("app");
    await app.opened;
    app.socket.send(JSON.stringify(snapshot("main")));
    const record = { type: "instrumentation", at: 1, event: { type: "flag", flag: "premium", value: true } };
    app.socket.send(JSON.stringify({ ...record, windowId: "other" }));
    app.socket.send(JSON.stringify({ ...record, windowId: "main" }));
    await until(() => panel.messages.length === 2);
    expect(panel.messages[1]).toEqual({ ...record, windowId: "main" });
    app.socket.close();
    panel.socket.close();
  });

  it.each(["panel", "app"])("sends the public catalog to an authenticated %s", async (role) => {
    const panel = connect(role);
    await panel.opened;
    await until(() => panel.catalogs.length === 1);
    expect(panel.catalogs[0]).toEqual({
      routes: [{ id: "/notes/$id", files: { shared: "src/routes/notes/$id.tsx" } }],
      env: [{ name: "PUBLIC_API_URL", value: "https://api.example.com", source: ".env" }],
    });
    panel.socket.close();
  });

  it("refuses bus connections from other web origins", async () => {
    const foreign = connect("panel", { Origin: "https://example.com" });
    const [result] = await Promise.race([foreign.opened.then(() => ["open"]), once(foreign.socket as never, "error")]);
    expect(result).not.toBe("open");
  });

  it("a second build on the same port warns and keeps building", async () => {
    const second = spawn("bun", [fixture, String(port)], { cwd: root });
    let text = "";
    second.stdout.on("data", (chunk) => (text += chunk));
    second.stderr.on("data", (chunk) => (text += chunk));
    await until(() => text.includes("ready"));
    second.kill();
    expect(text).toContain(`flyck devtools not started on port ${port}`);
  });

  it("stops when the watcher closes", async () => {
    server.stdin.end();
    await waitFor("closed");
    await expect(fetch(base)).rejects.toThrow();
  });
});

describe("devtools plugin", () => {
  it("starts nothing in production", () => {
    const plugin = devtoolsPlugin({ root: "/", platform: "ios", mode: "production" }, {});
    expect(plugin.buildStart).toBeUndefined();
    expect(plugin.options).toBeUndefined();
  });

  it("injects the client registration only in development", () => {
    const names = (mode: "development" | "production") =>
      devtools({ root: "/", platform: "ios", mode } as never).map((plugin) => plugin.name);
    expect(names("production")).toEqual(["flyck:devtools"]);
    expect(names("development")).toContain("flyck:register:@flyck/devtools");
  });

  const defines = (platform: "ios" | "android", port: number) => {
    const plugin = devtoolsPlugin({ root: "/", platform, mode: "development" }, { port });
    const input: { transform?: { define?: Record<string, string> } } = {};
    (plugin.options as (input: unknown) => void)(input);
    return input.transform!.define!;
  };

  it("hands the development bundle a session token next to the port", () => {
    const first = defines("ios", 9000);
    expect(first.__FLYCK_DEVTOOLS_PORT__).toBe("9000");
    expect(JSON.parse(first.__FLYCK_DEVTOOLS_TOKEN__!)).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  // The dev server builds each platform separately, and only the first build hosts the bus;
  // a second platform's bundle with its own token would be refused by that bus.
  it("gives every platform's build on one port the same token, so each app reaches the one bus", () => {
    const ios = defines("ios", 9001);
    const android = defines("android", 9001);
    expect(android.__FLYCK_DEVTOOLS_TOKEN__).toBe(ios.__FLYCK_DEVTOOLS_TOKEN__);
    expect(defines("ios", 9002).__FLYCK_DEVTOOLS_TOKEN__).not.toBe(ios.__FLYCK_DEVTOOLS_TOKEN__);
  });
});

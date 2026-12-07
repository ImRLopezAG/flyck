import { join } from "node:path";
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { once } from "node:events";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { devtoolsPlugin } from "./index";

const fixture = join(import.meta.dirname, "__fixtures__/serve.ts");
const port = 18790 + Math.floor(Math.random() * 1000);
const base = `http://127.0.0.1:${port}/__flyck`;
let server: ChildProcessWithoutNullStreams;
let output = "";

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

function connect(role: string, headers?: Record<string, string>) {
  const socket = new WebSocket(`ws://127.0.0.1:${port}/__flyck/bus?role=${role}`, { headers } as never);
  const messages: { type?: string }[] = [];
  const catalogs: unknown[] = [];
  socket.addEventListener("message", (event) => {
    const message = JSON.parse(String(event.data)) as { type?: string; catalog?: unknown };
    if (message.type === "catalog") catalogs.push(message.catalog);
    else messages.push(message);
  });
  return { socket, messages, catalogs, opened: once(socket as never, "open") };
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
    server = spawn("bun", [fixture, String(port)]);
    server.stdout.on("data", (chunk) => (output += chunk));
    server.stderr.on("data", (chunk) => (output += chunk));
    await waitFor("ready");
  });
  afterAll(() => {
    server.kill();
  });

  // notifications-routing — begin
  it("sends a test push only for a well-formed request from the panel's own origin", async () => {
    const post = (body: string, origin?: string) =>
      fetch(`${base}/push`, {
        method: "POST",
        headers: { "content-type": "application/json", ...(origin === undefined ? {} : { origin }) },
        body,
      });
    const push = JSON.stringify({ platform: "ios", title: "Hi", url: "myapp://notes/42" });
    expect((await post(push)).status).toBe(403);
    expect((await post(push, "https://evil.example")).status).toBe(403);
    const origin = `http://127.0.0.1:${port}`;
    expect((await post("not json", origin)).status).toBe(400);
    expect((await post(JSON.stringify({ platform: "web", title: "Hi" }), origin)).status).toBe(400);
    // The fixture runs in a folder without an Xcode project, so nothing is sent.
    const response = await post(push, origin);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: false, message: expect.stringContaining("bundle id") });
  });
  // notifications-routing — end

  it("serves the panel page and its script", async () => {
    const page = await fetch(base);
    expect(page.status).toBe(200);
    expect(await page.text()).toContain("/__flyck/panel.js");
    const script = await fetch(`${base}/panel.js`);
    expect(script.status).toBe(200);
    expect(script.headers.get("content-type")).toContain("javascript");
    expect(await script.text()).toContain("Navigators");
  });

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

  it("sends each panel the catalog the plugins published", async () => {
    const panel = connect("panel");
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
    const second = spawn("bun", [fixture, String(port)]);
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
  });
});

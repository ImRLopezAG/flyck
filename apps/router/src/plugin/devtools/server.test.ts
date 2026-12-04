import { join } from "node:path";
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { once } from "node:events";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { devtoolsPlugin } from "./index";

const fixture = join(import.meta.dirname, "__fixtures__/serve.ts");
const port = 18790 + Math.floor(Math.random() * 1000);
const base = `http://127.0.0.1:${port}/__nitro-router`;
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
  const socket = new WebSocket(`ws://127.0.0.1:${port}/__nitro-router/bus?role=${role}`, { headers } as never);
  const messages: unknown[] = [];
  socket.addEventListener("message", (event) => messages.push(JSON.parse(String(event.data))));
  return { socket, messages, opened: once(socket as never, "open") };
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

  it("serves the panel page and its script", async () => {
    const page = await fetch(base);
    expect(page.status).toBe(200);
    expect(await page.text()).toContain("/__nitro-router/panel.js");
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
    expect(text).toContain(`nitro-router devtools not started on port ${port}`);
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

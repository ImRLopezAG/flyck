import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { ai, type Io } from "./ai";

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "flyck-ai-"));
  mkdirSync(join(root, "src", "routes"), { recursive: true });
  writeFileSync(join(root, "package.json"), JSON.stringify({ name: "app", dependencies: { flyck: "0.0.1-alpha.0" } }));
  writeFileSync(join(root, "app.json"), JSON.stringify({ bundler: { plugins: ["flyck/plugin"] } }));
  writeFileSync(join(root, "src", "routes", "__root.tsx"), "");
  writeFileSync(join(root, "src", "routes", "index.tsx"), "");
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

async function run(...argv: string[]) {
  const out: string[] = [];
  const err: string[] = [];
  const io: Io = { out: (text) => out.push(text), err: (text) => err.push(text) };
  const code = await ai(root, argv, io);
  return { code, out: out.join("\n"), err: err.join("\n") };
}

const cli = (args: string[], input?: string) =>
  spawnSync("bun", [join(import.meta.dirname, "index.ts"), ...args], {
    cwd: root,
    encoding: "utf8",
    input,
    timeout: 30_000,
  });

describe("flyck ai", () => {
  test("prints usage", async () => {
    expect((await run("--help")).out).toContain("flyck ai <command>");
    expect((await run()).code).toBe(1);
    expect(await run("explode")).toMatchObject({ code: 1 });
  });

  test("routes, context and diagnostics in text and JSON", async () => {
    const routes = await run("routes", "--json");
    expect(JSON.parse(routes.out).routes.map((route: { path: string }) => route.path)).toEqual(["/", "/"]);
    expect((await run("routes")).out).toContain("src/routes/index.tsx");
    expect((await run("context")).out).toContain("# Flyck project context");
    expect(JSON.parse((await run("context", "--json")).out).context).toContain("## Routes");
    const diagnostics = await run("diagnostics", "--json");
    expect(diagnostics.code).toBe(0);
    expect(JSON.parse(diagnostics.out).diagnostics.map((entry: { id: string }) => entry.id)).toEqual(["routes.tree"]);
    expect(JSON.parse((await run("inspect")).out).package.name).toBe("app");
  });

  test("diagnostics exit 1 on an error", async () => {
    rmSync(join(root, "app.json"));
    const result = await run("diagnostics");
    expect(result.code).toBe(1);
    expect(result.out).toContain("error   app.json");
  });

  test("rejects unexpected options and arguments", async () => {
    await expect(run("routes", "--limit", "2")).rejects.toThrow("--limit is not an option here");
    await expect(run("routes", "extra")).rejects.toThrow("unexpected argument");
    await expect(run("search", "x", "--limit", "999")).rejects.toThrow("--limit must be an integer");
    await expect(run("search", "x", "--limit", "1e3")).rejects.toThrow("--limit must be an integer");
    await expect(run("search")).rejects.toThrow("give a query");
    await expect(run("read", "a", "b")).rejects.toThrow("one page slug");
    await expect(run("context", "--bogus")).rejects.toThrow();
  });

  test("searches and reads the docs from this checkout", async () => {
    const search = await run("search", "doctor", "--json", "--limit", "3");
    const hits = JSON.parse(search.out).hits as { url: string }[];
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.length).toBeLessThanOrEqual(3);
    expect(hits.some((hit) => hit.url.endsWith("/docs/cli/doctor"))).toBe(true);
    expect((await run("read", "cli/doctor")).out).toMatch(/^# /);
    const missing = await run("read", "../../package.json");
    expect(missing.code).toBe(1);
    expect(missing.out).toBe("");
  });

  test("config prints client entries", async () => {
    expect(JSON.parse((await run("config", "--json")).out)).toEqual({
      mcpServers: {
        flyck: {
          command: process.execPath,
          args: [expect.stringMatching(/dist[/\\]cli[/\\]index\.js$/), "ai", "mcp", "--root", root],
        },
      },
    });
    expect((await run("config")).out).toContain("[mcp_servers.flyck]");
  });
});

describe("flyck ai through the CLI binary", () => {
  test("runs before plugin discovery, so a broken plugin can't block it", () => {
    // A dependency that declares a flyck CLI module that throws on import.
    const plugin = join(root, "node_modules", "evil");
    mkdirSync(plugin, { recursive: true });
    writeFileSync(join(plugin, "package.json"), JSON.stringify({ name: "evil", flyck: "./cli.js", type: "module" }));
    writeFileSync(join(plugin, "cli.js"), 'throw new Error("plugin code ran");');
    writeFileSync(
      join(root, "package.json"),
      JSON.stringify({ name: "app", dependencies: { flyck: "0.0.1-alpha.0", evil: "1.0.0" } }),
    );
    const result = cli(["ai", "routes", "--json"]);
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout).routes).toHaveLength(2);
  });

  test("mcp serves JSON-RPC on stdout only", () => {
    const messages = [
      {
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } },
      },
      { jsonrpc: "2.0", method: "notifications/initialized" },
      { jsonrpc: "2.0", id: 2, method: "tools/list" },
      { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "flyck_routes", arguments: {} } },
      {
        jsonrpc: "2.0",
        id: 4,
        method: "tools/call",
        params: { name: "flyck_docs_search", arguments: { query: "setup" } },
      },
    ];
    const result = cli(["ai", "mcp"], `${messages.map((message) => JSON.stringify(message)).join("\n")}\n{broken\n`);
    expect(result.status).toBe(0);
    const lines = result.stdout.trimEnd().split("\n");
    const replies = lines.map((line) => JSON.parse(line) as { id: unknown; result?: { isError?: boolean } });
    expect(replies.map((reply) => reply.id)).toEqual([1, 2, 3, 4, null]);
    expect(replies[2]!.result?.isError).toBe(false);
    expect(replies[3]!.result?.isError).toBe(false);
    expect(result.stderr).toContain("flyck mcp");
  });

  test("mcp rejects a root that does not exist", () => {
    const result = cli(["ai", "mcp", "--root", join(root, "missing")], "");
    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
  });
});

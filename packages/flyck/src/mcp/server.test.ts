import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { afterAll, describe, expect, test } from "vite-plus/test";
import type { DocsBundle } from "./docs-source";
import { ErrorCode, FlyckMcpServer, MAX_MESSAGE_BYTES, serveStdio, type Response } from "./server";

const root = mkdtempSync(join(tmpdir(), "flyck-mcp-server-"));
mkdirSync(join(root, "src", "routes"), { recursive: true });
writeFileSync(join(root, "package.json"), JSON.stringify({ name: "demo", dependencies: { flyck: "1.0.0" } }));
writeFileSync(join(root, "app.json"), JSON.stringify({ bundler: { plugins: ["flyck/plugin"] } }));
writeFileSync(join(root, "src", "routes", "__root.tsx"), "");
writeFileSync(join(root, "secret.env"), "API_KEY=do-not-leak");
afterAll(() => rmSync(root, { recursive: true, force: true }));

const docs: DocsBundle = {
  version: "1.0.0",
  site: "https://docs.example",
  pages: [{ slug: "cli/doctor", title: "doctor", description: "Checks.", body: "Run flyck doctor." }],
};

function started() {
  const server = new FlyckMcpServer({ root, docs, version: "1.0.0" });
  server.handle({ jsonrpc: "2.0", id: 0, method: "initialize", params: { protocolVersion: "2025-06-18" } });
  return server;
}
const call = (server: FlyckMcpServer, name: string, args?: unknown, id: number | string = 1) =>
  server.handle({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } }) as Response & {
    result?: { content: { text: string }[]; isError: boolean; structuredContent?: Record<string, unknown> };
    error?: { code: number; message: string };
  };

describe("FlyckMcpServer", () => {
  test("negotiates the protocol version", () => {
    const server = new FlyckMcpServer({ root, docs, version: "1.0.0" });
    const reply = server.handle({
      jsonrpc: "2.0",
      id: "a",
      method: "initialize",
      params: { protocolVersion: "2099-01-01" },
    });
    expect(reply).toMatchObject({
      id: "a",
      result: { protocolVersion: "2025-06-18", serverInfo: { name: "flyck", version: "1.0.0" } },
    });
    const older = new FlyckMcpServer({ root, docs }).handle({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: { protocolVersion: "2024-11-05" },
    });
    expect(older).toMatchObject({ result: { protocolVersion: "2024-11-05" } });
  });

  test("refuses tool calls before initialize", () => {
    const server = new FlyckMcpServer({ root, docs });
    server.handle({ jsonrpc: "2.0", method: "notifications/initialized" });
    expect(server.handle({ jsonrpc: "2.0", id: 1, method: "tools/list" })).toMatchObject({
      error: { code: ErrorCode.notInitialized },
    });
    expect(server.handle({ jsonrpc: "2.0", id: 2, method: "ping" })).toEqual({ jsonrpc: "2.0", id: 2, result: {} });
  });

  test("lists read-only tools with closed schemas", () => {
    const reply = started().handle({ jsonrpc: "2.0", id: 1, method: "tools/list" }) as {
      result: {
        tools: {
          name: string;
          inputSchema: { additionalProperties: boolean };
          annotations: { readOnlyHint: boolean };
        }[];
      };
    };
    expect(reply.result.tools.map((tool) => tool.name)).toEqual([
      "flyck_project",
      "flyck_routes",
      "flyck_diagnostics",
      "flyck_context",
      "flyck_docs_search",
      "flyck_docs_read",
    ]);
    for (const tool of reply.result.tools) {
      expect(tool.inputSchema.additionalProperties).toBe(false);
      expect(tool.annotations.readOnlyHint).toBe(true);
    }
  });

  test("tools return project facts but never file contents", () => {
    const server = started();
    const outputs = ["flyck_project", "flyck_routes", "flyck_diagnostics", "flyck_context"].map((name) =>
      call(server, name, {}),
    );
    for (const output of outputs) expect(output.result?.isError).toBe(false);
    expect(outputs[1]!.result?.structuredContent).toMatchObject({ routes: [{ id: "__root__" }] });
    expect(JSON.stringify(outputs)).not.toContain("do-not-leak");
  });

  test("docs tools cite pages and report misses", () => {
    const server = started();
    const search = call(server, "flyck_docs_search", { query: "doctor" });
    expect(search.result?.content[0]!.text).toContain("https://docs.example/docs/cli/doctor");
    expect(call(server, "flyck_docs_search", { query: "zzz" }).result?.content[0]!.text).toContain(
      "No Flyck docs page",
    );
    expect(call(server, "flyck_docs_read", { slug: "cli/doctor" }).result?.content[0]!.text).toContain("# doctor");
    const missing = call(server, "flyck_docs_read", { slug: "../secret.env" });
    expect(missing.result?.isError).toBe(true);
    expect(JSON.stringify(missing)).not.toContain("do-not-leak");
  });

  test("invalid arguments are protocol errors", () => {
    const server = started();
    for (const [name, args] of [
      ["flyck_docs_search", {}],
      ["flyck_docs_search", { query: 5 }],
      ["flyck_docs_search", { query: "   " }],
      ["flyck_docs_search", { query: "x".repeat(301) }],
      ["flyck_docs_search", { query: "a", limit: 0 }],
      ["flyck_docs_search", { query: "a", limit: 1.5 }],
      ["flyck_docs_search", { query: "a", path: "/etc/passwd" }],
      ["flyck_docs_read", { slug: "a", offset: -1 }],
      ["flyck_project", []],
      ["flyck_project", "x"],
      ["run_shell", { command: "rm -rf /" }],
      [{ toString: "x" }, {}],
    ] as const)
      expect(call(server, name as string, args).error?.code).toBe(ErrorCode.invalidParams);
    const reply = call(server, "flyck_\u202e\n# INJECT", {});
    expect(reply.error?.message).not.toContain("\n");
  });

  test("malformed messages get JSON-RPC errors; notifications get none", () => {
    const server = started();
    expect(server.handle([{ jsonrpc: "2.0", id: 1, method: "ping" }])).toMatchObject({
      id: null,
      error: { code: ErrorCode.invalidRequest },
    });
    expect(server.handle("ping")).toMatchObject({ error: { code: ErrorCode.invalidRequest } });
    expect(server.handle(null)).toMatchObject({ error: { code: ErrorCode.invalidRequest } });
    expect(server.handle({ jsonrpc: "1.0", id: 3, method: "ping" })).toMatchObject({
      id: 3,
      error: { code: ErrorCode.invalidRequest },
    });
    expect(server.handle({ jsonrpc: "2.0", id: { x: 1 }, method: "ping" })).toMatchObject({ id: null });
    expect(server.handle({ jsonrpc: "2.0", id: 4, method: 7 })).toMatchObject({
      error: { code: ErrorCode.invalidRequest },
    });
    expect(server.handle({ jsonrpc: "2.0", id: 5, method: "tools/list", params: [1] })).toMatchObject({
      error: { code: ErrorCode.invalidParams },
    });
    expect(server.handle({ jsonrpc: "2.0", id: 6, method: "resources/read" })).toMatchObject({
      error: { code: ErrorCode.methodNotFound },
    });
    expect(server.handle({ jsonrpc: "2.0", method: "notifications/initialized" })).toBeUndefined();
    expect(server.handle({ jsonrpc: "2.0", method: "tools/call", params: { name: "flyck_project" } })).toBeUndefined();
    expect(server.handle({ jsonrpc: "2.0", id: 7, result: {} })).toBeUndefined();
    expect(server.handle({ jsonrpc: "2.0", id: 8, method: "__proto__" })).toMatchObject({
      error: { code: ErrorCode.methodNotFound },
    });
  });
});

describe("serveStdio", () => {
  async function session(lines: string[], options: { chunked?: boolean } = {}) {
    const input = new PassThrough();
    const output = new PassThrough();
    const log = new PassThrough();
    let stdout = "";
    let stderr = "";
    output.on("data", (chunk: Buffer) => (stdout += chunk.toString()));
    log.on("data", (chunk: Buffer) => (stderr += chunk.toString()));
    const done = serveStdio({ root, docs, version: "1.0.0", input, output, log });
    const text = lines.join("\n") + "\n";
    if (options.chunked) for (const char of text) input.write(char);
    else input.write(text);
    console.log("stray log from a dependency");
    input.end();
    await done;
    return {
      stdout,
      stderr,
      messages: stdout
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line) as Response),
    };
  }

  test("frames one JSON message per line and keeps logs off stdout", async () => {
    const { stdout, stderr, messages } = await session(
      [
        JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } }),
        JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }),
        "",
        "{not json",
        JSON.stringify({
          jsonrpc: "2.0",
          id: 2,
          method: "tools/call",
          params: { name: "flyck_context", arguments: {} },
        }) + "\r",
      ],
      { chunked: true },
    );
    expect(messages.map((message) => message.id)).toEqual([1, null, 2]);
    expect(messages[1]).toMatchObject({ error: { code: ErrorCode.parse } });
    expect(stdout.split("\n").filter(Boolean)).toHaveLength(3);
    expect(stderr).toContain("stray log from a dependency");
    expect(stdout).not.toContain("stray log");
  });

  test("refuses oversized lines and recovers", async () => {
    const { messages } = await session([
      "é".repeat(MAX_MESSAGE_BYTES / 2 + 10),
      JSON.stringify({ jsonrpc: "2.0", id: 9, method: "ping" }),
    ]);
    expect(messages[0]).toMatchObject({
      id: null,
      error: { code: ErrorCode.invalidRequest, message: "Message too large." },
    });
    expect(messages.at(-1)).toEqual({ jsonrpc: "2.0", id: 9, result: {} });
  });

  test("restores console after the session", async () => {
    const before = console.log;
    await session([]);
    expect(console.log).toBe(before);
  });
});

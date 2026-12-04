import { createRequire } from "node:module";
import { describe, expect, it, vi } from "vite-plus/test";
const bridge = vi.hoisted(() => ({ fetch: vi.fn(), install: vi.fn() }));
vi.mock("nitro-networking", () => ({
  Networking: { fetch: bridge.fetch },
  RequestMethod: { GET: 0, HEAD: 1, POST: 2, PUT: 3, PATCH: 4, DELETE: 5, OPTIONS: 6 },
}));
// Load the pinned SDK's actual IO processor, without the React Native entry point.
const require = createRequire(import.meta.url);
const sdk = require.resolve("@tursodatabase/sync-react-native/lib/module/internal/ioProcessor.js", {
  paths: [require.resolve("@nitro-router/turso/package.json")],
});
const io = await import(/* @vite-ignore */ sdk);
vi.mock("@nitro-router/turso", () => ({
  installTurso: bridge.install,
  setHttpImpl: (fetch: unknown) => io.setHttpImpl(fetch),
  Database: class {
    async connect() {}
  },
}));
const { turso } = await import("./turso");

describe("Turso HTTP bridge", () => {
  it("uses a Turso-only adapter for POST bytes, headers and fresh auth tokens", async () => {
    const globalFetch = globalThis.fetch;
    await turso({ path: "sync.db", url: "libsql://notes.turso.io" });
    expect(globalThis.fetch).toBe(globalFetch);
    const response = new Uint8Array([7, 8]).buffer;
    bridge.fetch.mockResolvedValue({ status: 201, arrayBuffer: async () => response });
    const bytes = new Uint8Array([0, 1, 2, 0]).subarray(1, 3);
    let token = "first";
    const context = { baseUrl: "libsql://notes.turso.io/", authToken: async () => token };
    const item = {
      getKind: () => "HTTP",
      getHttpRequest: () => ({
        method: "POST",
        path: "/sync",
        headers: { "Content-Type": "application/octet-stream" },
        body: bytes,
      }),
      setStatus: vi.fn(),
      pushBuffer: vi.fn(),
      done: vi.fn(),
      poison: vi.fn(),
    };
    await io.processIoItem(item, context);
    expect(item.poison).not.toHaveBeenCalled();
    expect(bridge.fetch).toHaveBeenLastCalledWith("https://notes.turso.io/sync", {
      method: 2,
      headers: { "Content-Type": "application/octet-stream", Authorization: "Bearer first" },
      body: new Uint8Array([1, 2]).buffer,
    });
    expect(item.setStatus).toHaveBeenCalledWith(201);
    expect(item.pushBuffer).toHaveBeenCalledWith(response);
    expect(item.done).toHaveBeenCalledOnce();
    token = "second";
    await io.processIoItem(item, context);
    expect(bridge.fetch.mock.calls.at(-1)![1].headers.Authorization).toBe("Bearer second");
    expect(globalThis.fetch).toBe(globalFetch);
  });
});

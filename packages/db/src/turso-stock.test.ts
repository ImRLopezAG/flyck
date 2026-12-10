import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

// A stand-in for Turso's IO module: stock 0.8.4 has no `setHttpImpl`; the patched SDK adds it.
const sdk = vi.hoisted(() => ({
  io: {} as Record<string, unknown>,
  options: undefined as unknown,
  connect: vi.fn(),
}));
vi.mock("#turso/io", () => sdk.io);
vi.mock("#turso/database", () => ({
  Database: class {
    constructor(options: unknown) {
      sdk.options = options;
    }
    connect = sdk.connect;
  },
}));
vi.mock("./hybrid", () => ({ createHybrid: () => ({ install: vi.fn() }) }));
vi.mock("nitro-networking", () => ({ Networking: { fetch: vi.fn() }, RequestMethod: { POST: 2 } }));

function useSdk(io: Record<string, unknown>) {
  for (const key of Object.keys(sdk.io)) delete sdk.io[key];
  Object.assign(sdk.io, { setFileSystemImpl: vi.fn() }, io);
}

beforeEach(() => {
  vi.resetModules();
  sdk.options = undefined;
});
afterEach(() => vi.restoreAllMocks());

describe("stock Turso SDK, without setHttpImpl", () => {
  beforeEach(() => useSdk({}));

  it("loads the native bridge without throwing and reports no HTTP hook", async () => {
    const native = await import("./native");
    expect(native.setHttpImpl).toBeUndefined();
  });

  it("opens a local database fully", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { openTurso } = await import("./turso");
    await openTurso({ path: "notes.db" });
    expect(sdk.options).toEqual({ path: "notes.db" });
    expect(sdk.connect).toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });

  it("keeps sync off and warns once, naming the upstream need", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { openTurso } = await import("./turso");
    const first = await openTurso({ path: "sync.db", url: "libsql://notes.turso.io", authToken: "t" });
    await openTurso({ path: "sync2.db", url: "libsql://notes.turso.io" });
    // Also visible where production builds (which skip the warning) can see it.
    expect(String(first.syncStatus.error)).toMatch(/local-only/);
    expect(sdk.options).toEqual({ path: "sync2.db" });
    expect(warn).toHaveBeenCalledOnce();
    expect(String(warn.mock.calls[0]![0])).toMatch(/setHttpImpl.*@tursodatabase\/sync-react-native/);
  });
});

describe("patched Turso SDK, with setHttpImpl", () => {
  it("injects the Nitro Networking transport for sync", async () => {
    const setHttpImpl = vi.fn();
    useSdk({ setHttpImpl });
    const { openTurso } = await import("./turso");
    await openTurso({ path: "sync.db", url: "libsql://notes.turso.io" });
    expect(setHttpImpl).toHaveBeenCalledOnce();
    expect(setHttpImpl.mock.calls[0]![0]).toBeTypeOf("function");
    expect(sdk.options).toEqual({ path: "sync.db", url: "libsql://notes.turso.io" });
  });

  it("ignores a non-function setHttpImpl export", async () => {
    useSdk({ setHttpImpl: "nope" });
    const native = await import("./native");
    expect(native.setHttpImpl).toBeUndefined();
  });
});

describe("Turso imports", () => {
  it("never imports a patch-only Turso export by name", async () => {
    const { readFileSync } = await import("node:fs");
    for (const file of ["./native.ts", "./turso.ts"]) {
      const source = readFileSync(new URL(file, import.meta.url).pathname, "utf8");
      expect(source).not.toMatch(/import\s*\{[^}]*setHttpImpl[^}]*\}\s*from\s*"#turso/);
      expect(source).not.toMatch(/export\s*\{[^}]*setHttpImpl[^}]*\}\s*from/);
    }
  });
});

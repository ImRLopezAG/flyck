import { describe, expect, it, vi } from "vite-plus/test";
const state = vi.hoisted(() => ({ options: undefined as unknown, connect: vi.fn(), install: vi.fn() }));
vi.mock("./native", () => ({
  installTurso: state.install,
  setHttpImpl: vi.fn(),
  Database: class {
    constructor(options: unknown) {
      state.options = options;
    }
    connect = state.connect;
  },
}));
import { openTurso as turso } from "./turso";

describe("local Turso", () => {
  it("opens app.db without URL or network setup", async () => {
    const previousFetch = globalThis.fetch;
    await turso();
    expect(state.options).toEqual({ path: "app.db" });
    expect(state.install).toHaveBeenCalled();
    expect(state.connect).toHaveBeenCalled();
    expect(globalThis.fetch).toBe(previousFetch);
  });
  it("preserves an explicit local path", async () => {
    await turso({ path: "notes.db" });
    expect(state.options).toEqual({ path: "notes.db" });
  });
});

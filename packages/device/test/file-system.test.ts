import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  copy,
  download,
  exists,
  FileSystemError,
  info,
  paths,
  readText,
  setFileSystemNative,
  writeBytes,
  writeText,
} from "../file-system/src/index";
import type { FileSystem as NativeFileSystem } from "../file-system/src/specs/FileSystem.nitro";

/** A native module whose methods the test fills in; the rest throw if called. */
function fakeNative(overrides: Partial<Record<keyof NativeFileSystem, unknown>>) {
  const fake = new Proxy(overrides, {
    get(target, key) {
      if (key in target) return target[key as keyof typeof target];
      if (key === "documentDirectory") return "file:///data/documents/";
      if (key === "cacheDirectory") return "file:///data/cache/";
      return () => {
        throw new Error(`unexpected native call ${String(key)}`);
      };
    },
  }) as unknown as NativeFileSystem;
  setFileSystemNative(fake);
  return fake;
}

afterEach(() => setFileSystemNative());

describe("file-system", () => {
  it("reads the app's directories from native", () => {
    fakeNative({});
    expect(paths.documents).toBe("file:///data/documents/");
    expect(paths.cache).toBe("file:///data/cache/");
  });

  it("rejects paths that are not file:// URLs, naming the expected form", async () => {
    fakeNative({});
    await expect(readText("notes.txt")).rejects.toThrow(TypeError);
    await expect(readText("/data/notes.txt")).rejects.toThrow(/file:\/\/ URL for `uri`/);
    await expect(copy("file:///a", "b")).rejects.toThrow(/for `to`/);
    await expect(readText("file:///data/a#b.txt")).rejects.toThrow(/raw "#" or "\?"/);
    await expect(readText("file:///data/a.txt?x")).rejects.toThrow(TypeError);
  });

  it("encodes raw spaces in paths", async () => {
    const read: string[] = [];
    fakeNative({ readText: async (uri: string) => (read.push(uri), "") });
    await readText("file:///data/my notes.txt");
    expect(read).toEqual(["file:///data/my%20notes.txt"]);
  });

  it("passes calls through and defaults append to false", async () => {
    const writes: unknown[] = [];
    fakeNative({
      writeText: async (...args: unknown[]) => void writes.push(args),
      readText: async () => "hello",
    });
    await writeText("file:///data/documents/a.txt", "hello");
    await writeText("file:///data/documents/a.txt", " world", { append: true });
    expect(writes).toEqual([
      ["file:///data/documents/a.txt", "hello", false],
      ["file:///data/documents/a.txt", " world", true],
    ]);
    expect(await readText("file:///data/documents/a.txt")).toBe("hello");
  });

  it("writes only the viewed bytes of a typed array", async () => {
    let written: ArrayBuffer | undefined;
    fakeNative({
      writeBytes: async (_uri: string, data: ArrayBuffer) => {
        written = data;
      },
    });
    const bytes = new Uint8Array([1, 2, 3, 4, 5]).subarray(1, 4);
    await writeBytes("file:///data/cache/b.bin", bytes);
    expect([...new Uint8Array(written!)]).toEqual([2, 3, 4]);
  });

  it("turns native failures into coded errors", async () => {
    fakeNative({
      readText: async () => {
        throw new Error("HybridFileSystem.readText(...): not-found: file:///x does not exist.");
      },
      info: async () => {
        throw new Error("something unexpected");
      },
    });
    const missing = await readText("file:///x").catch((error: unknown) => error);
    expect(missing).toBeInstanceOf(FileSystemError);
    expect(missing).toMatchObject({ code: "not-found", message: "file:///x does not exist." });
    await expect(info("file:///y")).rejects.toMatchObject({ code: "io", message: "something unexpected" });
  });

  it("reports exists from info", async () => {
    fakeNative({
      info: async (uri: string) => ({ exists: uri.endsWith("yes"), isDirectory: false, size: 0, modifiedAt: 0 }),
    });
    expect(await exists("file:///yes")).toBe(true);
    expect(await exists("file:///no")).toBe(false);
  });

  it("downloads with progress, mapping an unknown length to null", async () => {
    const calls: unknown[][] = [];
    fakeNative({
      download: async (
        id: string,
        url: string,
        to: string,
        headers: Record<string, string>,
        interval: number,
        onProgress: (loaded: number, total: number) => void,
      ) => {
        calls.push([url, to, headers, interval]);
        onProgress(10, -1);
        onProgress(20, 20);
        return { status: 200, size: 20 };
      },
    });
    const progress: unknown[] = [];
    const task = download("https://example.com/f.bin", "file:///data/cache/f.bin", {
      headers: { authorization: "Bearer t" },
      onProgress: (value) => progress.push(value),
    });
    expect(await task.promise).toEqual({ uri: "file:///data/cache/f.bin", status: 200, size: 20 });
    expect(calls).toEqual([
      ["https://example.com/f.bin", "file:///data/cache/f.bin", { authorization: "Bearer t" }, 100],
    ]);
    expect(progress).toEqual([
      { loaded: 10, total: null },
      { loaded: 20, total: 20 },
    ]);
  });

  it("cancels a download by its id, and reports cancelled and http failures by code", async () => {
    const cancelled: string[] = [];
    let reject: ((error: Error) => void) | undefined;
    const started: string[] = [];
    fakeNative({
      download: (id: string) =>
        new Promise((_, rejectDownload) => {
          reject = (error) => rejectDownload(error);
          started.push(id);
        }),
      cancelDownload: (id: string) => {
        cancelled.push(id);
        reject?.(new Error("cancelled: The download was cancelled."));
      },
    });
    const task = download("https://example.com/big.bin", "file:///data/cache/big.bin");
    task.cancel();
    await expect(task.promise).rejects.toMatchObject({ code: "cancelled" });
    expect(cancelled).toEqual(started);
    expect(started).toHaveLength(1);

    fakeNative({
      download: async () => {
        throw new Error("http 404: https://example.com/missing returned 404.");
      },
    });
    await expect(download("https://example.com/missing", "file:///data/cache/m").promise).rejects.toMatchObject({
      code: "http",
      status: 404,
    });
  });

  it("refuses a download URL that is not http(s)", () => {
    fakeNative({});
    expect(() => download("ftp://example.com/f", "file:///data/cache/f")).toThrow(/http\(s\) URL/);
  });

  it("names the plugin option when the native module is missing", () => {
    expect(() => paths.documents).toThrow(/List "file-system" in the @flyck\/device\/plugin "modules" option/);
    vi.restoreAllMocks();
  });
});

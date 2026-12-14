import { createElement } from "react";
import { act, create } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";
import { ImageFactory } from "nitro-ui-renderer/hybrids";
import { entryFor, retain } from "../src/cache";
import {
  decodedBytes,
  getMemoryCacheStats,
  Image,
  prefetch,
  setImageCacheNative,
  setMemoryCacheLimit,
  setMemoryCacheSize,
} from "../src/index";
import { blurhashSize, placeholderCacheStats, placeholderImage } from "../src/placeholder";
import type { SharedScheduler } from "../src/scheduler";
import type { ImageCache as NativeImageCache } from "../src/specs/ImageCache.nitro";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const SLOT = Symbol.for("flyck.frameScheduler");
const flush = () => new Promise<void>((resolve) => setTimeout(() => resolve(), 0));
const stubFactory = ImageFactory as unknown as { rawCalls: { width: number; height: number }[] };

/** A stand-in for the List's shared scheduler (version 1): tasks run when the test runs a slice. */
function installScheduler() {
  let level: 0 | 1 | 2 = 0;
  const tasks: { run: () => void; priority: string; label: string }[] = [];
  const listeners = new Set<(level: 0 | 1 | 2, previous: 0 | 1 | 2) => void>();
  const scheduler: SharedScheduler = {
    version: 1,
    schedule(run, options = {}) {
      const task = { run, priority: options.priority ?? "visible", label: options.label ?? "task" };
      tasks.push(task);
      return () => {
        const index = tasks.indexOf(task);
        if (index >= 0) tasks.splice(index, 1);
      };
    },
    pressure: () => level,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    reportPressure(_source, next) {
      const previous = level;
      level = next;
      if (previous !== next) for (const listener of listeners) listener(next, previous);
    },
  };
  (globalThis as Record<symbol, unknown>)[SLOT] = scheduler;
  return {
    scheduler,
    tasks,
    setLevel: (next: 0 | 1 | 2) => scheduler.reportPressure("test", next),
    runSlice: () => {
      for (const task of tasks.splice(0)) task.run();
    },
  };
}

/** A native cache whose files have the given pixel sizes; fetches can be held. */
function fakeCache(sizes: Record<string, [number, number]> = {}, hold?: Map<string, () => void>) {
  const fetched: string[] = [];
  setImageCacheNative({
    async fetch(url: string, _headers: unknown, key: string) {
      fetched.push(url);
      if (hold !== undefined) await new Promise<void>((resolve) => hold.set(url, resolve));
      const [width, height] = sizes[url] ?? [100, 100];
      return { path: `/cache/${key}`, width, height };
    },
    async probe(path: string) {
      return { path, width: 10, height: 10 };
    },
    async read() {
      return new ArrayBuffer(4);
    },
    cachedPath: () => undefined,
    async clear() {},
  } as unknown as NativeImageCache);
  return fetched;
}

beforeEach(() => {
  setMemoryCacheSize(100);
  setMemoryCacheLimit({ bytes: 96 * 1024 * 1024 });
});
afterEach(() => {
  setImageCacheNative();
  delete (globalThis as Record<symbol, unknown>)[SLOT];
});

describe("target sizes", () => {
  it("estimates a decode at the view's pixel size, never above the image's own", () => {
    // A 4000 x 3000 photo in a 100 x 100 pt view at 3x fills 300 x 300 px: cover scales by 0.1.
    expect(decodedBytes({ width: 4000, height: 3000 }, { width: 100, height: 100 })).toBe(400 * 300 * 4);
    expect(decodedBytes({ width: 4000, height: 3000 }, { width: 100, height: 100 }, 2)).toBe(267 * 200 * 4);
    // A small image in a big view stays its own size.
    expect(decodedBytes({ width: 64, height: 64 }, { width: 400, height: 400 })).toBe(64 * 64 * 4);
    // No view size: the whole image. No image size: 256 x 256.
    expect(decodedBytes({ width: 1000, height: 500 })).toBe(1000 * 500 * 4);
    expect(decodedBytes({ width: 0, height: 0 })).toBe(256 * 256 * 4);
  });

  it("grows an entry's estimate to the largest view that shows it", async () => {
    fakeCache({ "https://example.com/a.jpg": [4000, 4000] });
    const small = entryFor("https://example.com/a.jpg", "memory-disk", { width: 50, height: 50 });
    await small.info();
    expect(small.bytes).toBe(150 * 150 * 4);
    entryFor("https://example.com/a.jpg", "memory-disk", { width: 100, height: 100 });
    expect(small.bytes).toBe(300 * 300 * 4);
    entryFor("https://example.com/a.jpg", "memory-disk", { width: 20, height: 20 });
    expect(small.bytes).toBe(300 * 300 * 4);
  });

  it("caps a BlurHash's decode at 64 px a side, keeping its aspect ratio", () => {
    expect(blurhashSize()).toEqual({ width: 32, height: 32 });
    expect(blurhashSize(400, 200)).toEqual({ width: 64, height: 32 });
    expect(blurhashSize(0, 10)).toEqual({ width: 32, height: 32 });
  });
});

describe("memory limits", () => {
  it("evicts by estimated bytes, least recently used first, but never an image a view shows", async () => {
    const sizes: Record<string, [number, number]> = {
      "https://example.com/a.jpg": [100, 100],
      "https://example.com/b.jpg": [100, 100],
      "https://example.com/c.jpg": [100, 100],
    };
    fakeCache(sizes);
    setMemoryCacheLimit({ bytes: 2 * 100 * 100 * 4 });
    const a = entryFor("https://example.com/a.jpg");
    const release = retain(a);
    await a.info();
    const b = entryFor("https://example.com/b.jpg");
    await b.info();
    const c = entryFor("https://example.com/c.jpg");
    await c.info();
    // a is the oldest but shown, so b goes.
    expect(entryFor("https://example.com/a.jpg")).toBe(a);
    expect(entryFor("https://example.com/c.jpg")).toBe(c);
    expect(getMemoryCacheStats()).toMatchObject({ entries: 2, inUse: 1, bytes: 2 * 100 * 100 * 4 });
    expect(entryFor("https://example.com/b.jpg")).not.toBe(b);
    release();
    release();
    expect(a.users).toBe(0);
  });

  it("refuses a byte limit that is negative or not a number", () => {
    expect(() => setMemoryCacheLimit({ bytes: -1 })).toThrow(RangeError);
    expect(() => setMemoryCacheLimit({ bytes: Number.NaN })).toThrow(RangeError);
  });

  it("halves under moderate pressure, keeps only shown images under critical, and recovers its limit", async () => {
    const { setLevel } = installScheduler();
    fakeCache();
    const shown = entryFor("https://example.com/shown.jpg");
    retain(shown);
    await shown.info();
    for (let index = 0; index < 9; index++) await entryFor(`https://example.com/${index}.jpg`).info();
    setMemoryCacheLimit({ bytes: 10 * 100 * 100 * 4 });
    expect(getMemoryCacheStats().entries).toBe(10);
    setLevel(1);
    expect(getMemoryCacheStats()).toMatchObject({ entries: 5, byteLimit: 5 * 100 * 100 * 4 });
    setLevel(2);
    expect(getMemoryCacheStats()).toMatchObject({ entries: 1, inUse: 1 });
    expect(entryFor("https://example.com/shown.jpg")).toBe(shown);
    setLevel(0);
    expect(getMemoryCacheStats().byteLimit).toBe(10 * 100 * 100 * 4);
    for (let index = 0; index < 9; index++) await entryFor(`https://example.com/${index}.jpg`).info();
    expect(getMemoryCacheStats().entries).toBe(10);
  });

  it("an Image view retains its entry while mounted and passes its fixed size", async () => {
    fakeCache({ "https://example.com/view.jpg": [3000, 3000] });
    let tree: ReturnType<typeof create> | undefined;
    await act(async () => {
      tree = create(
        createElement(Image, { source: "https://example.com/view.jpg", layout: { width: 100, height: 50 } }),
      );
      await flush();
    });
    const entry = entryFor("https://example.com/view.jpg");
    expect(entry.users).toBe(1);
    expect(entry.target).toEqual({ width: 100, height: 50 });
    expect(entry.bytes).toBe(300 * 300 * 4);
    act(() => tree!.unmount());
    expect(entry.users).toBe(0);
  });
});

describe("scheduled work", () => {
  it("holds visible work under pressure and refills slots on recovery", async () => {
    const { setLevel } = installScheduler();
    const hold = new Map<string, () => void>();
    const fetched = fakeCache({}, hold);
    const urls = Array.from({ length: 5 }, (_, i) => `https://example.com/visible-${i}`);
    setLevel(1);
    const done = Promise.all(urls.map((url) => entryFor(url).info()));
    expect(fetched).toHaveLength(2);
    setLevel(2);
    hold.get(urls[0]!)!();
    await flush();
    expect(fetched).toHaveLength(2);
    setLevel(0);
    expect(fetched).toHaveLength(5);
    for (const resolve of hold.values()) resolve();
    await done;
  });

  it("starts four prefetches at once and the rest in background slices as each finishes", async () => {
    const { tasks, runSlice } = installScheduler();
    const hold = new Map<string, () => void>();
    const fetched = fakeCache({}, hold);
    const urls = Array.from({ length: 6 }, (_, index) => `https://example.com/p${index}.jpg`);
    const done = prefetch(urls);
    await flush();
    expect(fetched).toHaveLength(4);
    hold.get(urls[0]!)!();
    await flush();
    expect(fetched).toHaveLength(4);
    expect(tasks.map((task) => [task.priority, task.label])).toEqual([["background", "image.prefetch"]]);
    runSlice();
    await flush();
    expect(fetched).toHaveLength(5);
    for (const url of urls.slice(1, 5)) hold.get(url)!();
    await flush();
    runSlice();
    await flush();
    hold.get(urls[5]!)!();
    await done;
    expect(fetched).toHaveLength(6);
  });

  it("downloads one prefetch at a time under critical pressure", async () => {
    const { setLevel } = installScheduler();
    setLevel(2);
    const hold = new Map<string, () => void>();
    const fetched = fakeCache({}, hold);
    void prefetch(["https://example.com/x.jpg", "https://example.com/y.jpg"]);
    await flush();
    expect(fetched).toHaveLength(1);
  });

  it("decodes a placeholder in a frame slice, not inside the call, and checks the hash at once", async () => {
    const { tasks, runSlice } = installScheduler();
    const before = stubFactory.rawCalls.length;
    const image = placeholderImage({ blurhash: "LEHV6nWB2yk8pyo0adR*.7kCMdnj", width: 300, height: 150 });
    expect(stubFactory.rawCalls.length).toBe(before);
    expect(tasks.map((task) => task.label)).toEqual(["image.placeholder"]);
    runSlice();
    await image;
    expect(stubFactory.rawCalls.at(-1)).toMatchObject({ width: 64, height: 32 });
    expect(() => placeholderImage({ blurhash: "nope" })).toThrow(TypeError);
  });

  it("drops cached placeholders under critical pressure", async () => {
    const { setLevel, runSlice } = installScheduler();
    const pending = placeholderImage({ blurhash: "LEHV6nWB2yk8pyo0adR*.7kCMdnj", width: 8, height: 8 });
    runSlice();
    await pending;
    expect(placeholderCacheStats().entries).toBeGreaterThan(0);
    setLevel(2);
    expect(placeholderCacheStats()).toEqual({ entries: 0, bytes: 0 });
    const next = placeholderImage({ blurhash: "LEHV6nWB2yk8pyo0adR*.7kCMdnj", width: 64, height: 32 });
    runSlice();
    await next;
    expect(stubFactory.rawCalls.at(-1)).toMatchObject({ width: 16, height: 8 });
    expect(placeholderCacheStats()).toEqual({ entries: 0, bytes: 0 });
  });
});

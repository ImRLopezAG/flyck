import { createElement } from "react";
import { act, create } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";
import { ImageLoader } from "nitro-ui-renderer/hybrids";
import { entryFor } from "../src/cache";
import {
  clearDiskCache,
  getCachePath,
  Image,
  prefetch,
  resizeModeFor,
  setImageCacheNative,
  setMemoryCacheSize,
} from "../src/index";
import type { ImageCache as NativeImageCache } from "../src/specs/ImageCache.nitro";

/** A native cache that records calls and answers from a fake disk. */
function fakeCache(
  options: {
    fail?: (url: string) => string | undefined;
    /** Holds each fetch until the test resolves it. */
    hold?: Map<string, () => void>;
    /** Fails reads of these paths once each. */
    missing?: Set<string>;
  } = {},
) {
  const calls = { fetch: [] as unknown[][], read: [] as string[], probe: [] as string[], cleared: 0 };
  const disk = new Set<string>();
  const native = {
    async fetch(url: string, headers: Record<string, string>, key: string, persist: boolean) {
      calls.fetch.push([url, headers, key, persist]);
      if (options.hold !== undefined) await new Promise<void>((resolve) => options.hold!.set(url, resolve));
      const failure = options.fail?.(url);
      if (failure !== undefined) throw new Error(failure);
      if (persist) disk.add(key);
      return { path: `/cache/${key}`, width: 640, height: 480 };
    },
    async probe(path: string) {
      calls.probe.push(path);
      return { path, width: 10, height: 20 };
    },
    async read(path: string) {
      calls.read.push(path);
      if (options.missing?.delete(path)) throw new Error(`${path} does not exist.`);
      return new ArrayBuffer(4);
    },
    cachedPath: (key: string) => (disk.has(key) ? `/cache/${key}` : undefined),
    async clear() {
      calls.cleared++;
      disk.clear();
    },
  };
  setImageCacheNative(native as unknown as NativeImageCache);
  return calls;
}

/** The loaders the stub renderer has created (a field only the unit-test stub has). */
const stubLoaders = ImageLoader as unknown as { created: unknown[] };

const flush = () => new Promise<void>((resolve) => setTimeout(() => resolve(), 0));

beforeEach(() => {
  stubLoaders.created = [];
  setMemoryCacheSize(100);
});

afterEach(() => setImageCacheNative());

describe("cache", () => {
  it("shares one loader per source and policy from memory", () => {
    fakeCache();
    const first = entryFor("https://example.com/a.jpg");
    expect(entryFor("https://example.com/a.jpg")).toBe(first);
    expect(entryFor({ uri: "https://example.com/a.jpg" })).toBe(first);
    expect(entryFor("https://example.com/a.jpg", "memory")).not.toBe(first);
    expect(stubLoaders.created).toHaveLength(2);
  });

  it("does not share loaders for the disk and none policies", () => {
    fakeCache();
    expect(entryFor("https://example.com/a.jpg", "disk")).not.toBe(entryFor("https://example.com/a.jpg", "disk"));
    expect(entryFor("https://example.com/a.jpg", "none")).not.toBe(entryFor("https://example.com/a.jpg", "none"));
  });

  it("evicts the least recently used loader past capacity", () => {
    fakeCache();
    setMemoryCacheSize(2);
    const a = entryFor("https://example.com/a.jpg");
    entryFor("https://example.com/b.jpg");
    entryFor("https://example.com/a.jpg");
    entryFor("https://example.com/c.jpg");
    // a was used after b, so b is the one evicted.
    expect(entryFor("https://example.com/a.jpg")).toBe(a);
    expect(stubLoaders.created).toHaveLength(3);
    entryFor("https://example.com/b.jpg");
    expect(stubLoaders.created).toHaveLength(4);
  });

  it("downloads to disk for memory-disk and disk, to a temporary file for memory and none", async () => {
    const calls = fakeCache();
    for (const policy of ["memory-disk", "disk", "memory", "none"] as const)
      await entryFor(`https://example.com/${policy}.jpg`, policy).info();
    expect(calls.fetch.map((call) => call[3])).toEqual([true, true, false, false]);
  });

  it("uses cacheKey and headers", async () => {
    const calls = fakeCache();
    await entryFor({ uri: "https://example.com/a.jpg?sig=1", headers: { authorization: "x" }, cacheKey: "a" }).info();
    expect(calls.fetch[0]).toEqual(["https://example.com/a.jpg?sig=1", { authorization: "x" }, "a", true]);
    expect(entryFor({ uri: "https://example.com/a.jpg?sig=2", cacheKey: "a" })).toBe(
      entryFor({ uri: "https://example.com/a.jpg?sig=1", cacheKey: "a" }),
    );
  });

  it("probes a local file instead of downloading it, decoding its path", async () => {
    const calls = fakeCache();
    const info = await entryFor("file:///data/my%20photo.jpg").info();
    expect(calls.probe).toEqual(["/data/my photo.jpg"]);
    expect(calls.fetch).toEqual([]);
    expect(info).toMatchObject({ width: 10, height: 20 });
  });

  it("reads the bytes from the file when the loader asks", async () => {
    const calls = fakeCache();
    const entry = entryFor("https://example.com/a.jpg");
    const loader = entry.loader as unknown as { load: () => Promise<ArrayBuffer> };
    await loader.load();
    expect(calls.read).toEqual(["/cache/https://example.com/a.jpg"]);
  });

  it("downloads once while a download is in flight, and tries again after a failure", async () => {
    let failing = true;
    const calls = fakeCache({ fail: () => (failing ? "http 503: unavailable" : undefined) });
    const entry = entryFor("https://example.com/a.jpg");
    await expect(Promise.all([entry.info(), entry.info()])).rejects.toThrow(/503/);
    expect(calls.fetch).toHaveLength(1);
    failing = false;
    await expect(entry.info()).resolves.toMatchObject({ width: 640 });
    expect(calls.fetch).toHaveLength(2);
  });

  it("does not retry a failed download as if a file had gone missing", async () => {
    const calls = fakeCache({ fail: () => "503" });
    const loader = entryFor("https://example.com/a.jpg").loader as unknown as { load: () => Promise<ArrayBuffer> };
    await expect(loader.load()).rejects.toThrow(/503/);
    expect(calls.fetch).toHaveLength(1);
  });

  it("validates the entire batch before starting a prefetch", async () => {
    const calls = fakeCache();
    await expect(prefetch(["https://example.com/a.jpg", "bad"])).rejects.toThrow();
    expect(calls.fetch).toHaveLength(0);
  });

  it("prefetches each URL once, to disk", async () => {
    const calls = fakeCache();
    await prefetch(["https://example.com/a.jpg", "https://example.com/a.jpg", { uri: "https://example.com/b.jpg" }]);
    expect(calls.fetch.map((call) => [call[0], call[3]])).toEqual([
      ["https://example.com/a.jpg", true],
      ["https://example.com/b.jpg", true],
    ]);
    expect(getCachePath("https://example.com/a.jpg")).toBe("/cache/https://example.com/a.jpg");
    await clearDiskCache();
    expect(getCachePath("https://example.com/a.jpg")).toBeUndefined();
  });

  it("keeps the new cache's download shared when an older request finishes", async () => {
    const url = "https://example.com/a.jpg";
    const old = new Map<string, () => void>();
    fakeCache({ hold: old });
    const previous = prefetch(url);
    const hold = new Map<string, () => void>();
    const calls = fakeCache({ hold });
    const current = prefetch(url);
    old.get(url)!();
    await previous;
    const view = entryFor(url, "disk").info();
    expect(calls.fetch).toHaveLength(1);
    hold.get(url)!();
    await Promise.all([current, view]);
  });

  it("shares a download in flight between prefetch and a view, but not between disk and temporary files", async () => {
    const calls = fakeCache();
    await Promise.all([prefetch("https://example.com/a.jpg"), entryFor("https://example.com/a.jpg", "disk").info()]);
    expect(calls.fetch).toHaveLength(1);
    await Promise.all([
      entryFor("https://example.com/b.jpg", "memory").info(),
      entryFor("https://example.com/b.jpg", "memory-disk").info(),
    ]);
    expect(calls.fetch).toHaveLength(3);
  });

  it("lets Nitro UI keep decoded images only for the memory policies", () => {
    fakeCache();
    const caching = (["memory-disk", "disk", "memory", "none"] as const).map(
      (policy) =>
        (
          entryFor(`https://example.com/${policy}.jpg`, policy).loader as unknown as {
            options: { allowCaching: boolean };
          }
        ).options.allowCaching,
    );
    expect(caching).toEqual([true, false, true, false]);
  });

  it("retries a failed image with the newest URL and headers for its key", async () => {
    let failing = true;
    const calls = fakeCache({ fail: () => (failing ? "http 403: expired" : undefined) });
    await expect(entryFor({ uri: "https://example.com/a.jpg?sig=1", cacheKey: "a" }).info()).rejects.toThrow(/403/);
    failing = false;
    const entry = entryFor({ uri: "https://example.com/a.jpg?sig=2", headers: { authorization: "y" }, cacheKey: "a" });
    await entry.info();
    expect(calls.fetch.at(-1)).toEqual(["https://example.com/a.jpg?sig=2", { authorization: "y" }, "a", true]);
  });

  it("downloads again when the file went missing before the loader read it", async () => {
    const calls = fakeCache({ missing: new Set(["/cache/https://example.com/a.jpg"]) });
    const entry = entryFor("https://example.com/a.jpg", "disk");
    const loader = entry.loader as unknown as { load: () => Promise<ArrayBuffer> };
    await expect(loader.load()).resolves.toBeInstanceOf(ArrayBuffer);
    expect(calls.fetch).toHaveLength(2);
    expect(calls.read).toHaveLength(2);
  });

  it("turns a native call that throws at once into a rejection", async () => {
    setImageCacheNative({
      fetch: () => {
        throw new Error("not an http(s) URL");
      },
    } as unknown as NativeImageCache);
    await expect(entryFor("https://example.com/a.jpg").info()).rejects.toThrow(/http\(s\)/);
  });

  it("refuses a memory cache size that is not a whole number of 0 or more", () => {
    expect(() => setMemoryCacheSize(-1)).toThrow(RangeError);
    expect(() => setMemoryCacheSize(1.5)).toThrow(RangeError);
  });

  it("refuses a source that is not a URL", () => {
    fakeCache();
    expect(() => entryFor("/data/photo.jpg")).toThrow(TypeError);
  });

  it("names flyck add image when the native module is missing", async () => {
    setImageCacheNative();
    await expect(prefetch("https://example.com/a.jpg")).rejects.toThrow(/bunx flyck add image/);
  });
});

describe("Image", () => {
  function render(element: ReturnType<typeof createElement>) {
    let renderer!: ReturnType<typeof create>;
    act(() => {
      renderer = create(element, {
        createNodeMock: () => ({ getFrame: () => ({ x: 0, y: 0, width: 1000, height: 1000 }) }),
      });
    });
    return renderer;
  }

  it("shows the cached loader with the mapped resize mode, and reports the size", async () => {
    fakeCache();
    const loads: unknown[] = [];
    const renderer = render(
      createElement(Image, { source: "https://example.com/a.jpg", contentFit: "fill", onLoad: (e) => loads.push(e) }),
    );
    await act(flush);
    const image = renderer.root.findByType("NitroImage" as never);
    expect(image.props.resizeMode).toBe("stretch");
    expect(image.props.image).toBe(entryFor("https://example.com/a.jpg").loader);
    expect(image.props.recyclingKey).toBe("https://example.com/a.jpg");
    expect(loads).toEqual([{ width: 640, height: 480 }]);
  });

  it("picks scale-down's mode once the image and view sizes are known", async () => {
    fakeCache();
    const renderer = render(createElement(Image, { source: "https://example.com/a.jpg", contentFit: "scale-down" }));
    await act(flush);
    // 640x480 fits inside the 1000x1000 view: shown at its own size.
    expect(renderer.root.findByType("NitroImage" as never).props.resizeMode).toBe(resizeModeFor("none"));
  });

  it("reports an error status and keeps the placeholder beneath", async () => {
    fakeCache({ fail: () => "HybridImageCache.fetch(...): http 404: https://example.com/missing.jpg returned 404." });
    const errors: unknown[] = [];
    const renderer = render(
      createElement(Image, {
        source: "https://example.com/missing.jpg",
        placeholder: { blurhash: "LEHV6nWB2yk8pyo0adR*.7kCMdnj" },
        onError: (e) => errors.push(e),
        layout: { width: 100, height: 100 },
      }),
    );
    await act(flush);
    expect(errors).toEqual([{ message: expect.stringContaining("http 404"), status: 404 }]);
    const images = renderer.root.findAllByType("NitroImage" as never);
    expect(images).toHaveLength(2);
    expect(images[0]!.props.image).toMatchObject({ width: 32, height: 32 });
    expect(renderer.root.findByType("NitroView" as never).props.layout).toEqual({ width: 100, height: 100 });
  });

  it("does not report the load again when contentFit changes", async () => {
    fakeCache();
    const loads: unknown[] = [];
    const props = { source: "https://example.com/a.jpg", onLoad: (e: unknown) => loads.push(e) };
    const renderer = render(createElement(Image, { ...props, contentFit: "cover" }));
    await act(flush);
    act(() => renderer.update(createElement(Image, { ...props, contentFit: "scale-down" })));
    await act(flush);
    expect(loads).toHaveLength(1);
    expect(renderer.root.findByType("NitroImage" as never).props.resizeMode).toBe(resizeModeFor("none"));
  });

  it("reports only the newest source when an older one finishes later", async () => {
    const hold = new Map<string, () => void>();
    fakeCache({ hold });
    const loads: string[] = [];
    const show = (uri: string) =>
      createElement(Image, { source: uri, onLoad: () => loads.push(uri), cachePolicy: "none" });
    const renderer = render(show("https://example.com/a.jpg"));
    act(() => renderer.update(show("https://example.com/b.jpg")));
    await act(flush);
    hold.get("https://example.com/b.jpg")!();
    await act(flush);
    hold.get("https://example.com/a.jpg")!();
    await act(flush);
    expect(loads).toEqual(["https://example.com/b.jpg"]);
  });

  it("drops a placeholder hash that turns invalid", async () => {
    fakeCache();
    const warn = console.warn;
    const warnings: unknown[] = [];
    console.warn = (message: unknown) => warnings.push(message);
    try {
      const props = { source: "https://example.com/a.jpg", layout: { width: 100, height: 100 } };
      const renderer = render(
        createElement(Image, { ...props, placeholder: { blurhash: "LEHV6nWB2yk8pyo0adR*.7kCMdnj" } }),
      );
      await act(flush);
      expect(renderer.root.findAllByType("NitroImage" as never)).toHaveLength(2);
      act(() => renderer.update(createElement(Image, { ...props, placeholder: { blurhash: "nope" } })));
      await act(flush);
      expect(renderer.root.findAllByType("NitroImage" as never)).toHaveLength(1);
      expect(warnings).toHaveLength(1);
    } finally {
      console.warn = warn;
    }
  });

  it("shows an image placeholder from its own cache entry beneath the image", async () => {
    fakeCache();
    const renderer = render(
      createElement(Image, { source: "https://example.com/a.jpg", placeholder: "https://example.com/thumb.jpg" }),
    );
    await act(flush);
    const [below, main] = renderer.root.findAllByType("NitroImage" as never);
    expect(below!.props.image).toBe(entryFor("https://example.com/thumb.jpg").loader);
    expect(main!.props.image).toBe(entryFor("https://example.com/a.jpg").loader);
  });

  it("shows nothing for a null source", () => {
    fakeCache();
    const renderer = render(createElement(Image, { source: null }));
    expect(renderer.root.findByType("NitroImage" as never).props.image).toBeUndefined();
  });
});

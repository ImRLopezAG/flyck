import { createElement } from "react";
import { act, create } from "react-test-renderer";
import { afterEach, expect, it } from "vite-plus/test";
import { entryFor } from "../src/cache";
import { Image, getMemoryCacheStats, prefetch, setImageCacheNative, setMemoryCacheLimit } from "../src/index";
import type { ImageCache } from "../src/specs/ImageCache.nitro";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function install(mib: number, wait?: () => Promise<void>) {
  const started: string[] = [];
  setImageCacheNative({
    cacheBudgetMiB: () => mib,
    async fetch(url: string) {
      started.push(url);
      await wait?.();
      return { path: url, width: 1000, height: 1000 };
    },
    async read(path: string) {
      started.push(path);
      await wait?.();
      return new ArrayBuffer(1);
    },
  } as unknown as ImageCache);
  return started;
}
afterEach(() => setImageCacheNative());

it("shares a low-memory slot across prefetch, visible fetch and encoded read", async () => {
  const release: (() => void)[] = [];
  const started = install(16, () => new Promise<void>((resolve) => release.push(resolve)));
  const first = prefetch("https://example.com/a");
  const loader = entryFor("https://example.com/b").loader as unknown as { load(): Promise<ArrayBuffer> };
  const second = loader.load();
  expect(started).toHaveLength(1);
  release.shift()!();
  await first;
  await flush();
  expect(started).toHaveLength(2);
  release.shift()!();
  await flush();
  expect(started).toHaveLength(3);
  release.shift()!();
  await second;
});

it("reads a ready image before starting more queued downloads", async () => {
  const release: (() => void)[] = [];
  const started = install(16, () => new Promise<void>((resolve) => release.push(resolve)));
  const loads = ["a", "b", "c"].map((key) => {
    const loader = entryFor(`https://example.com/${key}`).loader as unknown as { load(): Promise<ArrayBuffer> };
    return loader.load();
  });
  for (let i = 0; i < 6; i++) {
    release.shift()!();
    await flush();
  }
  await Promise.all(loads);
  expect(started.slice(0, 3)).toEqual(["https://example.com/a", "https://example.com/b", "https://example.com/a"]);
});

it("asks Nitro for view sizing and accounts for a shared original at full resolution", async () => {
  install(48);
  const props = { source: "https://example.com/photo", layout: { width: 50, height: 50 } };
  let tree!: ReturnType<typeof create>;
  await act(async () => {
    tree = create(createElement(Image, props));
  });
  const entry = entryFor(props.source);
  expect(tree.root.findByType("NitroImage" as never).props.decodeSize).toBe("view");
  expect(entry.bytes).toBe(150 * 150 * 4);
  await act(async () => tree.update(createElement(Image, { ...props, decodeSize: "original" })));
  expect(tree.root.findByType("NitroImage" as never).props.decodeSize).toBe("original");
  expect(entry.bytes).toBe(1000 * 1000 * 4);
  act(() => tree.unmount());
});

it("bounds device defaults and retains explicit limits", () => {
  install(16);
  expect(getMemoryCacheStats()).toMatchObject({ byteLimit: 16 * 1024 * 1024, entryLimit: 17 });
  install(512);
  expect(getMemoryCacheStats()).toMatchObject({ byteLimit: 96 * 1024 * 1024, entryLimit: 100 });
  install(16);
  setMemoryCacheLimit({ entries: 3, bytes: 5000000 });
  expect(getMemoryCacheStats()).toMatchObject({ byteLimit: 5000000, entryLimit: 3 });
});

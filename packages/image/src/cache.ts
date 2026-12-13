import { NitroModules } from "nitro-core";
import { ImageLoader } from "nitro-ui-renderer/hybrids";
import type { CachedImageFile, ImageCache as NativeImageCache } from "./specs/ImageCache.nitro";

/**
 * Where an image may be kept:
 * - `memory-disk` (default): on disk across launches, and decoded in memory while recently used.
 * - `disk`: on disk only; each view decodes it again.
 * - `memory`: decoded in memory while recently used; the download is a temporary file, removed at
 *   the next launch.
 * - `none`: neither; every view downloads (to a temporary file) and decodes it again.
 */
export type CachePolicy = "memory-disk" | "disk" | "memory" | "none";

/** A remote image, with the headers to fetch it with and an optional key to cache it under. */
export interface RemoteSource {
  uri: string;
  headers?: Record<string, string>;
  /** Caches the image under this key instead of its URL, such as when the URL carries a signature that changes. */
  cacheKey?: string;
}

/** A URL string, a remote source object, or a local `file://` URL. */
export type ImageSource = string | RemoteSource;

/** What the image's file says about it. */
export interface ImageInfo {
  /** Pixels. 0 when the header could not be read. */
  width: number;
  height: number;
  /** A plain file path to the image on disk. */
  path: string;
}

/** One image as the component uses it: a shared loader, and the file it reads, fetched once. */
export interface CacheEntry {
  key: string;
  loader: ImageLoader;
  info: () => Promise<ImageInfo>;
  /** Fetches with this URL and these headers from now on, such as a newly signed URL for the same key. */
  retarget: (source: Resolved) => void;
}

export interface Resolved {
  uri: string;
  headers: Record<string, string>;
  key: string;
  local: boolean;
}

let override: NativeImageCache | undefined;
let created: NativeImageCache | undefined;

function native(): NativeImageCache {
  if (override !== undefined) return override;
  if (created !== undefined) return created;
  try {
    const Hybrid = NitroModules.getHybridClass("flyck_image.ImageCache") as new () => NativeImageCache;
    created = new Hybrid();
    return created;
  } catch (cause) {
    throw new Error(
      "flyck: Image needs @flyck/image's native module. Run `bunx flyck add image`, then rebuild the app (nitro-ui ios / nitro-ui android).",
      { cause },
    );
  }
}

/** Replaces the native module, such as with a fake in a test. Pass nothing to restore it. */
export function setImageCacheNative(next?: NativeImageCache) {
  override = next;
  memory.clear();
  inflight.clear();
}

/** The source's URL, headers and cache key. A plain path is a mistake in the calling code. */
export function resolveSource(source: ImageSource): Resolved {
  const { uri, headers = {}, cacheKey } = typeof source === "string" ? { uri: source } : source;
  if (typeof uri !== "string" || !/^(https?|file):\/\//i.test(uri))
    throw new TypeError(`flyck: Image needs an http(s) or file:// URL, not ${JSON.stringify(uri)}.`);
  const local = /^file:\/\//i.test(uri);
  return { uri, headers, key: cacheKey ?? uri, local };
}

/** Downloads in flight by key, so views showing one image share one download. */
const inflight = new Map<string, Promise<CachedImageFile>>();

/** Runs native work, turning a synchronous throw (no native module, a bad URL) into a rejection. */
function call<T>(work: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve) => resolve(work()));
}

function fetchFile(resolved: Resolved, persist: boolean): Promise<CachedImageFile> {
  if (resolved.local) return call(() => native().probe(decodeURIComponent(resolved.uri.replace(/^file:\/\//i, ""))));
  const id = `${persist ? "disk" : "temp"}:${resolved.key}`;
  const running = inflight.get(id);
  if (running !== undefined) return running;
  const started = call(() => native().fetch(resolved.uri, resolved.headers, resolved.key, persist)).finally(() => {
    if (inflight.get(id) === started) inflight.delete(id);
  });
  inflight.set(id, started);
  return started;
}

/**
 * Loaders by key, most recently used last. A loader holds its decoded image while a view shows it,
 * so the first view to show an image decodes it and the next one reuses it.
 */
const memory = new Map<string, CacheEntry>();
let memoryCapacity = 100;

/** How many decoded images the memory cache keeps loaders for. Defaults to 100. */
export function setMemoryCacheSize(size: number) {
  if (!Number.isInteger(size) || size < 0)
    throw new RangeError(`flyck: the memory cache size must be a whole number of 0 or more, not ${size}.`);
  memoryCapacity = size;
  trim();
}

function trim() {
  while (memory.size > memoryCapacity) {
    const oldest = memory.keys().next().value as string;
    memory.delete(oldest);
  }
}

function createEntry(resolved: Resolved, policy: CachePolicy): CacheEntry {
  const persist = policy === "memory-disk" || policy === "disk";
  let current = resolved;
  let file: Promise<CachedImageFile> | undefined;
  // A failed fetch is forgotten, so the next view to show the image tries again.
  const info = () =>
    (file ??= fetchFile(current, persist).catch((error: unknown) => {
      file = undefined;
      throw error;
    }));
  // The loader asks for the bytes each time a view needs them decoded: Nitro UI decodes them at
  // the view's size, off the main thread. A downloaded file may have gone since (clearDiskCache,
  // or the system emptying the caches directory), so a failed read downloads it once more.
  const read = async () => {
    const requested = info();
    const downloaded = await requested;
    try {
      return await native().read(downloaded.path);
    } catch (error) {
      if (current.local) throw error;
      if (file === requested) file = undefined;
      return native().read((await info()).path);
    }
  };
  const loader = new ImageLoader(read, { allowCaching: policy === "memory-disk" || policy === "memory" });
  return {
    key: resolved.key,
    loader,
    info,
    retarget: (next) => {
      current = next;
    },
  };
}

/** The cache entry for a source under a policy: shared from memory when the policy allows. */
export function entryFor(source: ImageSource, policy: CachePolicy = "memory-disk"): CacheEntry {
  const resolved = resolveSource(source);
  const shared = policy === "memory-disk" || policy === "memory";
  if (!shared) return createEntry(resolved, policy);
  const id = `${policy}:${resolved.key}`;
  const found = memory.get(id);
  if (found !== undefined) {
    // Most recently used goes last.
    memory.delete(id);
    memory.set(id, found);
    found.retarget(resolved);
    return found;
  }
  const entry = createEntry(resolved, policy);
  memory.set(id, entry);
  trim();
  return entry;
}

/** Downloads images into the disk cache ahead of time, each URL once. Resolves when all are on disk. */
export async function prefetch(sources: ImageSource | readonly ImageSource[]): Promise<void> {
  const list = (Array.isArray(sources) ? sources : [sources]) as ImageSource[];
  const seen = new Set<string>();
  const pending: Promise<unknown>[] = [];
  for (const resolved of list.map(resolveSource)) {
    if (resolved.local || seen.has(resolved.key)) continue;
    seen.add(resolved.key);
    pending.push(fetchFile(resolved, true));
  }
  await Promise.all(pending);
}

/** Forgets the decoded images held in memory. Views showing them keep them until they redraw. */
export function clearMemoryCache() {
  memory.clear();
}

/** Deletes every image in the disk cache. */
export async function clearDiskCache(): Promise<void> {
  memory.clear();
  await native().clear();
}

/** The path of an image in the disk cache, or undefined when it is not there. */
export function getCachePath(source: ImageSource): string | undefined {
  const resolved = resolveSource(source);
  return resolved.local ? undefined : native().cachedPath(resolved.key);
}

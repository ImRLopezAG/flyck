import { NitroModules } from "nitro-core";
import { ImageLoader } from "nitro-ui-renderer/hybrids";
import { connectPressure, defer, onPressure, pressure } from "./scheduler";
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

/** A view's size in points, the size Nitro UI decodes an image at. */
export interface TargetSize {
  width: number;
  height: number;
}

/** One image as the component uses it: a shared loader, and the file it reads, fetched once. */
export interface CacheEntry {
  key: string;
  loader: ImageLoader;
  info: () => Promise<ImageInfo>;
  /** Fetches with this URL and these headers from now on, such as a newly signed URL for the same key. */
  retarget: (source: Resolved) => void;
  /** Estimated bytes of the decoded image at the largest view size it was asked for. */
  bytes: number;
  /** Views showing the entry now: the memory cache never evicts those, it would free nothing. */
  users: number;
  /** The largest view size it was shown at. */
  target: TargetSize | undefined;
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
  budget = undefined;
  files = workQueue();
  memory.clear();
  memoryBytes = 0;
  inflight.clear();
  prefetchQueue.length = 0;
  prefetchActive = 0;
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

// Bound fetches, local probes and encoded reads together. Nitro schedules the actual
// decode after the read resolves. Never occupy a slot while awaiting another queued job.
function workQueue() {
  let active = 0;
  // Let visible images reach the decoder even when a long list is still downloading.
  const reads: (() => void)[] = [];
  const pending: (() => void)[] = [];
  function pump() {
    while ((reads.length || pending.length) && active < concurrency()) {
      active++;
      (reads.shift() ?? pending.shift()!)();
    }
  }
  function run<T>(work: () => Promise<T>, queue = pending) {
    return new Promise<T>((resolve, reject) => {
      queue.push(() => {
        call(work)
          .then(resolve, reject)
          .finally(() => {
            active--;
            pump();
          });
      });
      pump();
    });
  }
  return { run, pump, read: (path: string) => run(() => native().read(path), reads) };
}
let files = workQueue();

function fetchFile(resolved: Resolved, persist: boolean): Promise<CachedImageFile> {
  if (resolved.local)
    return files.run(() => native().probe(decodeURIComponent(resolved.uri.replace(/^file:\/\//i, ""))));
  const id = `${persist ? "disk" : "temp"}:${resolved.key}`;
  const running = inflight.get(id);
  if (running !== undefined) return running;
  const started = files
    .run(() => native().fetch(resolved.uri, resolved.headers, resolved.key, persist))
    .finally(() => {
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
let memoryCapacity: number | undefined;
let memoryByteLimit: number | undefined;
let budget: number | undefined;

function deviceMiB() {
  if (budget !== undefined) return budget;
  try {
    const suggested = native().cacheBudgetMiB?.();
    if (Number.isFinite(suggested) && suggested > 0) return (budget = Math.max(8, Math.min(96, Math.floor(suggested))));
  } catch {
    // A missing module must still surface through the usual asynchronous load error.
  }
  return (budget = 96);
}

function entryLimit() {
  return memoryCapacity ?? Math.ceil((deviceMiB() * 100) / 96);
}

function byteLimit() {
  return (memoryByteLimit ?? deviceMiB() * 1024 * 1024) * PRESSURE_SHARE[pressure()];
}

function concurrency() {
  const mib = deviceMiB();
  const ceiling = [4, 2, 1] as const;
  return Math.min(mib <= 24 ? 1 : mib <= 48 ? 2 : 4, ceiling[pressure()]);
}

/** Sum of `bytes` over the entries in `memory`. */
let memoryBytes = 0;

/** Points to pixels when the screen scale is unknown: use 3x for the cache estimate. */
const ASSUMED_SCALE = 3;
/** Bytes assumed for an image whose size is not known yet (a 256 x 256 RGBA bitmap). */
const UNKNOWN_BYTES = 256 * 256 * 4;
/** Fraction of the byte limit kept under each pressure level: all, half, only what views show. */
const PRESSURE_SHARE = [1, 0.5, 0] as const;

/** How many decoded images the memory cache keeps loaders for. Defaults to at most 100. */
export function setMemoryCacheSize(size: number) {
  if (!Number.isInteger(size) || size < 0)
    throw new RangeError(`flyck: the memory cache size must be a whole number of 0 or more, not ${size}.`);
  memoryCapacity = size;
  trim();
}

/**
 * Bounds the memory cache by entries and by the estimated bytes of the decoded images: width x
 * height x 4 at the size of the largest view that showed each, at most the image's own size.
 * Device defaults cap at 100 entries, 96 MiB. Under the shared frame scheduler's pressure the byte limit halves
 * (moderate) or drops to the images on screen (critical), and returns once pressure clears.
 */
export function setMemoryCacheLimit(limit: { entries?: number; bytes?: number }) {
  if (limit.bytes !== undefined && (!Number.isFinite(limit.bytes) || limit.bytes < 0))
    throw new RangeError(`flyck: the memory cache byte limit must be 0 or more, not ${limit.bytes}.`);
  if (limit.entries !== undefined) setMemoryCacheSize(limit.entries);
  if (limit.bytes !== undefined) memoryByteLimit = limit.bytes;
  trim();
}

/** What the memory cache holds now, for profiling. */
export function getMemoryCacheStats() {
  let inUse = 0;
  for (const entry of memory.values()) if (entry.users > 0) inUse++;
  return {
    entries: memory.size,
    inUse,
    bytes: memoryBytes,
    byteLimit: byteLimit(),
    entryLimit: entryLimit(),
  };
}

/**
 * Estimated bytes of the decoded image: Nitro UI decodes at the view's pixel size, never above the
 * image's own. Without a view size, the whole image; without the image's size, 256 x 256.
 */
export function decodedBytes(image: { width: number; height: number }, view?: TargetSize, scale = ASSUMED_SCALE) {
  if (!(image.width > 0 && image.height > 0)) return UNKNOWN_BYTES;
  let factor = 1;
  if (view !== undefined && view.width > 0 && view.height > 0) {
    // The larger of the two ratios: `cover` fills both axes.
    factor = Math.min(1, Math.max((view.width * scale) / image.width, (view.height * scale) / image.height));
  }
  return Math.max(1, Math.round(image.width * factor)) * Math.max(1, Math.round(image.height * factor)) * 4;
}

/** Evicts least recently used entries no view shows until both limits hold. */
function trim() {
  const bytes = byteLimit();
  const entries = entryLimit();
  if (memory.size <= entries && memoryBytes <= bytes) return;
  for (const [id, entry] of memory) {
    if (memory.size <= entries && memoryBytes <= bytes) break;
    if (entry.users > 0) continue;
    memory.delete(id);
    memoryBytes -= entry.bytes;
  }
}

/** Sets an entry's estimated size and trims if it is cached. */
function setBytes(entry: InternalEntry, bytes: number) {
  if (bytes === entry.bytes) return;
  const cached = memory.get(entry.id) === entry;
  if (cached) memoryBytes += bytes - entry.bytes;
  entry.bytes = bytes;
  if (cached) trim();
}

/** Marks the entry shown by one more view; the returned function undoes it once. */
export function retain(entry: CacheEntry): () => void {
  entry.users++;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    entry.users--;
    if (entry.users === 0) trim();
  };
}

// Pressure from the shared scheduler shrinks the cache at once; recovery only raises the limit.
onPressure((level, previous) => {
  if (level > previous) trim();
  if (level < previous) {
    files.pump();
    pumpPrefetch();
  }
});

interface InternalEntry extends CacheEntry {
  id: string;
}

function createEntry(resolved: Resolved, policy: CachePolicy, id: string): InternalEntry {
  const persist = policy === "memory-disk" || policy === "disk";
  let current = resolved;
  let file: Promise<CachedImageFile> | undefined;
  let original = false;
  let size: { width: number; height: number } | undefined;
  // A failed fetch is forgotten, so the next view to show the image tries again.
  const info = () =>
    (file ??= fetchFile(current, persist).then(
      (found) => {
        size = { width: found.width, height: found.height };
        setBytes(entry, decodedBytes(size, entry.target));
        return found;
      },
      (error: unknown) => {
        file = undefined;
        throw error;
      },
    ));
  // The loader asks for the bytes each time a view needs them decoded: Nitro UI decodes them at
  // the view's size, off the main thread. A downloaded file may have gone since (clearDiskCache,
  // or the system emptying the caches directory), so a failed read downloads it once more.
  const read = async () => {
    const requested = info();
    const downloaded = await requested;
    try {
      return await files.read(downloaded.path);
    } catch (error) {
      if (current.local) throw error;
      if (file === requested) file = undefined;
      const retry = await info();
      return files.read(retry.path);
    }
  };
  const loader = new ImageLoader(read, { allowCaching: policy === "memory-disk" || policy === "memory" });
  const entry: InternalEntry = {
    id,
    key: resolved.key,
    loader,
    info,
    retarget: (next) => {
      current = next;
    },
    // Counted once the file's header gives the image's size: a guess would evict real entries.
    bytes: 0,
    users: 0,
    target: undefined,
  };
  return Object.assign(entry, {
    /** A view of this size shows the entry: the estimate grows to the largest one. */
    noteTarget(target: TargetSize | "original") {
      if (original) return;
      if (target === "original") {
        original = true;
        entry.target = undefined;
        if (size !== undefined) setBytes(entry, decodedBytes(size));
        return;
      }
      const known = entry.target;
      if (known !== undefined && known.width >= target.width && known.height >= target.height) return;
      entry.target = {
        width: Math.max(known?.width ?? 0, target.width),
        height: Math.max(known?.height ?? 0, target.height),
      };
      if (size !== undefined) setBytes(entry, decodedBytes(size, entry.target));
    },
  });
}

type TargetedEntry = InternalEntry & { noteTarget(target: TargetSize | "original"): void };

/**
 * The cache entry for a source under a policy: shared from memory when the policy allows.
 * `target`, the view's size in points when known, bounds the decoded size the cache accounts for.
 */
export function entryFor(
  source: ImageSource,
  policy: CachePolicy = "memory-disk",
  target?: TargetSize | "original",
): CacheEntry {
  const resolved = resolveSource(source);
  connectPressure();
  const shared = policy === "memory-disk" || policy === "memory";
  const id = `${policy}:${resolved.key}`;
  if (!shared) {
    const entry = createEntry(resolved, policy, id) as TargetedEntry;
    if (target !== undefined) entry.noteTarget(target);
    return entry;
  }
  const found = memory.get(id) as TargetedEntry | undefined;
  if (found !== undefined) {
    // Most recently used goes last.
    memory.delete(id);
    memory.set(id, found);
    found.retarget(resolved);
    if (target !== undefined) found.noteTarget(target);
    return found;
  }
  const entry = createEntry(resolved, policy, id) as TargetedEntry;
  if (target !== undefined) entry.noteTarget(target);
  memory.set(id, entry);
  memoryBytes += entry.bytes;
  trim();
  return entry;
}

const prefetchQueue: (() => void)[] = [];
let prefetchActive = 0;

/** Starts queued prefetches while fewer than the pressure allows run; later ones wait for a frame slice. */
function pumpPrefetch() {
  while (prefetchQueue.length > 0 && prefetchActive < concurrency()) {
    prefetchActive++;
    prefetchQueue.shift()!();
  }
}

/** Queues one prefetch download, started now when a slot is free and through the scheduler otherwise. */
function queuePrefetch(resolved: Resolved): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const start = () => {
      fetchFile(resolved, true)
        .then(resolve, reject)
        .finally(() => {
          prefetchActive--;
          // The next download starts in a background frame slice, not inside the frame that
          // delivered this one.
          if (prefetchQueue.length > 0) defer(pumpPrefetch, { priority: "background", label: "image.prefetch" });
        });
    };
    prefetchQueue.push(start);
    pumpPrefetch();
  });
}

/**
 * Downloads images into the disk cache ahead of time, each URL once. Resolves when all are on
 * disk. At most 4 download at once (2 under moderate pressure, 1 under critical); the rest start
 * in background slices of the shared frame scheduler.
 */
export async function prefetch(sources: ImageSource | readonly ImageSource[]): Promise<void> {
  const list = (Array.isArray(sources) ? sources : [sources]) as ImageSource[];
  const seen = new Set<string>();
  const pending: Promise<unknown>[] = [];
  connectPressure();
  for (const resolved of list.map(resolveSource)) {
    if (resolved.local || seen.has(resolved.key)) continue;
    seen.add(resolved.key);
    pending.push(queuePrefetch(resolved));
  }
  await Promise.all(pending);
}

/** Forgets the decoded images held in memory. Views showing them keep them until they redraw. */
export function clearMemoryCache() {
  memory.clear();
  memoryBytes = 0;
}

/** Deletes every image in the disk cache. */
export async function clearDiskCache(): Promise<void> {
  clearMemoryCache();
  await native().clear();
}

/** The path of an image in the disk cache, or undefined when it is not there. */
export function getCachePath(source: ImageSource): string | undefined {
  const resolved = resolveSource(source);
  return resolved.local ? undefined : native().cachedPath(resolved.key);
}

import { Android, iOS, type HybridObject } from "nitro-core";

export * from "#nitro/ImageCache";

/** An image file on disk and its pixel size, read from its header. */
export interface CachedImageFile {
  /** A plain file path, not a URL. */
  path: string;
  /** Pixels, or 0 when the header could not be read. */
  width: number;
  height: number;
}

/**
 * The disk side of `@flyck/image`: downloads image URLs into the app's cache directory
 * (`flyck-image/`, keyed by a SHA-256 of the cache key) and reads them back. Network and disk work
 * run off the main thread. Decoding stays with Nitro UI's `ImageLoader`, which decodes at the
 * view's size.
 */
@Android({
  language: "kotlin",
  implementation: { className: "HybridImageCache" },
})
@iOS({
  language: "swift",
  implementation: { className: "HybridImageCache" },
})
export declare class ImageCache extends HybridObject {
  public constructor();
  /** Suggested decoded cache size in MiB, based on device capacity. */
  cacheBudgetMiB(): number;
  /**
   * The cached file for `key`, downloading `url` first when it is not on disk yet. With
   * `persist: false` the file goes to a temporary location and is not kept for later requests.
   * Rejects with a message starting `http <status>:` for an error status.
   */
  fetch(url: string, headers: Record<string, string>, key: string, persist: boolean): Promise<CachedImageFile>;
  /** The pixel size of a local file, such as one from the photo picker. */
  probe(path: string): Promise<CachedImageFile>;
  /** A file's bytes. */
  read(path: string): Promise<ArrayBuffer>;
  /** The cached file's path for `key`, or undefined when it is not on disk. */
  cachedPath(key: string): string | undefined;
  /** Deletes every cached image file. */
  clear(): Promise<void>;
}

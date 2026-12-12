import { Android, iOS, type HybridObject } from "nitro-core";

export * from "#nitro/FileSystem";

/** One entry of a directory listing. */
export interface NativeFileEntry {
  name: string;
  /** A `file://` URL; directories end in `/`. */
  uri: string;
  isDirectory: boolean;
  /** Bytes; 0 for a directory. */
  size: number;
  /** Milliseconds since the epoch. */
  modifiedAt: number;
}

/** What `info` reports about a path. */
export interface NativeFileInfo {
  exists: boolean;
  isDirectory: boolean;
  size: number;
  modifiedAt: number;
}

/** A finished download. */
export interface NativeDownloadResult {
  /** The HTTP status of the final response. */
  status: number;
  /** Bytes written to the destination. */
  size: number;
}

/**
 * Files in the app's own storage: `FileManager` on iOS and `java.io` on Android. Work runs off the
 * main thread. Paths are `file://` URLs. Errors start with a code (`not-found:`, `exists:`,
 * `not-a-directory:`, `is-a-directory:`, `io:`, `network:`, `http <status>:` or `cancelled:`) that
 * the JavaScript side turns into `FileSystemError.code`.
 */
@Android({
  language: "kotlin",
  implementation: { className: "HybridFileSystem" },
})
@iOS({
  language: "swift",
  implementation: { className: "HybridFileSystem" },
})
export declare class FileSystem extends HybridObject {
  public constructor();
  /** The app's documents directory as a `file://` URL ending in `/`. Backed up; the user's data goes here. */
  readonly documentDirectory: string;
  /** The app's cache directory as a `file://` URL ending in `/`. The system may clear it when space runs low. */
  readonly cacheDirectory: string;

  readText(uri: string): Promise<string>;
  writeText(uri: string, text: string, append: boolean): Promise<void>;
  readBytes(uri: string): Promise<ArrayBuffer>;
  writeBytes(uri: string, data: ArrayBuffer, append: boolean): Promise<void>;
  /** Deletes a file, or a directory with `recursive`; a non-empty directory without it fails. */
  remove(uri: string, recursive: boolean): Promise<void>;
  list(uri: string): Promise<NativeFileEntry[]>;
  info(uri: string): Promise<NativeFileInfo>;
  makeDirectory(uri: string, intermediates: boolean): Promise<void>;
  /** Copies a file or directory; fails with `exists:` when the destination exists. */
  copy(from: string, to: string): Promise<void>;
  /** Moves a file or directory; fails with `exists:` when the destination exists. */
  move(from: string, to: string): Promise<void>;
  /**
   * Downloads `url` to `to`, writing to a temporary file first and moving it into place only on
   * success. `onProgress(loaded, total)` reports bytes, with `total` -1 when the server sends no
   * length, at most every `progressIntervalMs`, and once more at the end.
   */
  download(
    id: string,
    url: string,
    to: string,
    headers: Record<string, string>,
    progressIntervalMs: number,
    onProgress: (loaded: number, total: number) => void,
  ): Promise<NativeDownloadResult>;
  /** Stops the download started with `id`; its promise rejects with `cancelled:`. Unknown ids are ignored. */
  cancelDownload(id: string): void;
}

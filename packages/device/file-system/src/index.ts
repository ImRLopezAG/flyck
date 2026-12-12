import { NitroModules } from "nitro-core";
import type { FileSystem as NativeFileSystem, NativeFileEntry, NativeFileInfo } from "./specs/FileSystem.nitro";

const ERROR_CODES = [
  "not-found",
  "exists",
  "not-a-directory",
  "is-a-directory",
  "io",
  "network",
  "http",
  "cancelled",
] as const;

/** Why a file operation failed. `http` carries the response's `status`. */
export type FileSystemErrorCode = (typeof ERROR_CODES)[number];

/** A failed file operation, with a `code` to branch on. */
export class FileSystemError extends Error {
  override readonly name = "FileSystemError";
  constructor(
    readonly code: FileSystemErrorCode,
    message: string,
    /** The HTTP status, for `http` errors. */
    readonly status?: number,
    options?: { cause?: unknown },
  ) {
    super(message, options);
  }
}

/** One entry of a directory listing. */
export type FileEntry = NativeFileEntry;

/** What `info` reports. A missing path reports `exists: false` instead of failing. */
export type FileInfo = NativeFileInfo;

/** Download progress in bytes. `total` is null when the server sends no length. */
export interface DownloadProgress {
  loaded: number;
  total: number | null;
}

export interface DownloadOptions {
  /** Request headers, such as an authorization header. */
  headers?: Record<string, string>;
  /** Called as the download advances, at most every 100 ms, and once at the end. */
  onProgress?: (progress: DownloadProgress) => void;
}

export interface DownloadResult {
  /** The destination, now holding the downloaded file. */
  uri: string;
  /** The HTTP status of the final response. */
  status: number;
  /** Bytes written. */
  size: number;
}

/** A running download. */
export interface DownloadTask {
  /** Resolves when the file is in place; rejects with a `FileSystemError`. */
  promise: Promise<DownloadResult>;
  /** Stops the download; `promise` rejects with code `cancelled` and no file is left behind. */
  cancel(): void;
}

const PROGRESS_INTERVAL_MS = 100;
/** The code a native error message starts with; `http` carries the status after it. */
const CODES = new RegExp(`\\b(${ERROR_CODES.filter((code) => code !== "http").join("|")}|http (\\d{3})): `);

let override: NativeFileSystem | undefined;
let created: NativeFileSystem | undefined;

function native(): NativeFileSystem {
  if (override !== undefined) return override;
  if (created !== undefined) return created;
  try {
    const Hybrid = NitroModules.getHybridClass("filesystem.FileSystem") as new () => NativeFileSystem;
    created = new Hybrid();
    return created;
  } catch (cause) {
    throw new Error(
      'flyck: the file system needs @flyck/device/file-system\'s native module. List "file-system" in the @flyck/device/plugin "modules" option (or use "auto"), run flyck prepare and rebuild the app.',
      { cause },
    );
  }
}

/** Replaces the native module, such as with a fake in a test. Pass nothing to restore it. */
export function setFileSystemNative(next?: NativeFileSystem) {
  override = next;
}

/** A native failure as a `FileSystemError`, read from the code its message starts with. */
function toError(error: unknown): Error {
  // A bad argument is the calling code's mistake, not the file system's.
  if (error instanceof FileSystemError || error instanceof TypeError) return error;
  const message = error instanceof Error ? error.message : String(error);
  const match = CODES.exec(message);
  if (match === null) return new FileSystemError("io", message, undefined, { cause: error });
  const text = message.slice(match.index + match[0].length);
  if (match[2] !== undefined) return new FileSystemError("http", text, Number(match[2]), { cause: error });
  return new FileSystemError(match[1] as FileSystemErrorCode, text, undefined, { cause: error });
}

async function call<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    throw toError(error);
  }
}

/**
 * `uri` if it is a `file://` URL; anything else is a mistake in the calling code. A raw space is
 * encoded, since it is never valid in a URL. A raw `#` or `?` is refused: in a URL they start a
 * fragment or query, so `paths.documents + "a#b.txt"` would name the file `a`.
 */
function fileUri(uri: string, name = "uri"): string {
  if (typeof uri !== "string" || !uri.startsWith("file://"))
    throw new TypeError(
      `flyck: file-system needs a file:// URL for \`${name}\`, such as \`paths.documents + "notes.txt"\`, not ${JSON.stringify(uri)}.`,
    );
  if (/[#?]/.test(uri))
    throw new TypeError(
      `flyck: \`${name}\` contains a raw "#" or "?", which a file:// URL reads as a fragment or query. Encode the name with encodeURIComponent: ${JSON.stringify(uri)}.`,
    );
  return uri.replaceAll(" ", "%20");
}

/** The app's directories, as `file://` URLs ending in `/`. */
export const paths = {
  /** Kept until the app is deleted, and backed up. The user's data goes here. */
  get documents(): string {
    return native().documentDirectory;
  },
  /** Kept between launches, but the system may clear it when space runs low. */
  get cache(): string {
    return native().cacheDirectory;
  },
};

/** Reads a UTF-8 text file. */
export const readText = (uri: string) => call(() => native().readText(fileUri(uri)));

/** Writes a UTF-8 text file, replacing it, or adding to its end with `append`. The parent directory must exist. */
export const writeText = (uri: string, text: string, options: { append?: boolean } = {}) =>
  call(() => native().writeText(fileUri(uri), text, options.append ?? false));

/** Reads a file's bytes. */
export const readBytes = (uri: string) => call(() => native().readBytes(fileUri(uri)));

/** Writes bytes, replacing the file, or adding to its end with `append`. The parent directory must exist. */
export const writeBytes = (uri: string, data: ArrayBuffer | ArrayBufferView, options: { append?: boolean } = {}) => {
  const whole = data instanceof ArrayBuffer || (data.byteOffset === 0 && data.byteLength === data.buffer.byteLength);
  const buffer = (
    data instanceof ArrayBuffer
      ? data
      : whole
        ? data.buffer
        : data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength)
  ) as ArrayBuffer;
  return call(() => native().writeBytes(fileUri(uri), buffer, options.append ?? false));
};

/** Deletes a file, or a directory and everything in it with `recursive`. A missing path fails with `not-found`. */
export const remove = (uri: string, options: { recursive?: boolean } = {}) =>
  call(() => native().remove(fileUri(uri), options.recursive ?? false));

/** The entries of a directory, sorted by name. */
export const list = (uri: string) => call(() => native().list(fileUri(uri)));

/** Whether a path exists, whether it is a directory, its size and when it changed. */
export const info = (uri: string) => call(() => native().info(fileUri(uri)));

/** Whether a file or directory exists at `uri`. */
export const exists = async (uri: string) => (await info(uri)).exists;

/** Creates a directory, and with `intermediates` the missing ones above it; then an existing directory is fine. */
export const makeDirectory = (uri: string, options: { intermediates?: boolean } = {}) =>
  call(() => native().makeDirectory(fileUri(uri), options.intermediates ?? false));

/** Copies a file or directory. Fails with `exists` when `to` exists. */
export const copy = (from: string, to: string) => call(() => native().copy(fileUri(from, "from"), fileUri(to, "to")));

/** Moves a file or directory. Fails with `exists` when `to` exists. */
export const move = (from: string, to: string) => call(() => native().move(fileUri(from, "from"), fileUri(to, "to")));

let nextDownload = 0;

/**
 * Downloads `url` to the file `to`, replacing it. The file is written beside its destination and
 * moved into place only once complete, so `to` never holds half a download. An HTTP status of 400
 * or more fails with code `http` and the `status`.
 */
export function download(url: string, to: string, options: DownloadOptions = {}): DownloadTask {
  if (!/^https?:\/\//i.test(url))
    throw new TypeError(`flyck: download needs an http(s) URL, not ${JSON.stringify(url)}.`);
  const destination = fileUri(to, "to");
  const id = `download-${++nextDownload}`;
  const { onProgress } = options;
  const module = native();
  const promise = call(() =>
    module.download(id, url, destination, options.headers ?? {}, PROGRESS_INTERVAL_MS, (loaded, total) =>
      onProgress?.({ loaded, total: total < 0 ? null : total }),
    ),
  ).then((result) => ({ uri: destination, status: result.status, size: result.size }));
  return { promise, cancel: () => module.cancelDownload(id) };
}

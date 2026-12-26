import { loadHybrid } from "./hybrid";
import type { TransferRequest, TransferResult, Transfers } from "./specs/Transfers.nitro";

export type { TransferResult } from "./specs/Transfers.nitro";

/** The native transfer module, as `transfers` uses it. */
export interface NativeTransfers {
  start(request: TransferRequest): void;
  cancel(id: string): void;
  setListener(listener: (result: TransferResult) => void): void;
  acknowledge(id: string): void;
}

/**
 * A transfer: `id` names it in results and `cancel`. `file` is an absolute path or `file://` URL,
 * or a path relative to the app's documents (iOS) or files (Android) folder.
 */
export interface TransferOptions {
  id: string;
  url: string;
  file: string;
  headers?: Readonly<Record<string, string>> | undefined;
}

export interface UploadOptions extends TransferOptions {
  /** Defaults to `POST`. */
  method?: "POST" | "PUT" | "PATCH" | undefined;
}

export interface BackgroundTransfers {
  /** Downloads `url` into `file` natively, even if the app is suspended or killed meanwhile. */
  download(options: TransferOptions): void;
  /** Uploads `file` to `url` natively, even if the app is suspended or killed meanwhile. */
  upload(options: UploadOptions): void;
  /**
   * Stops the transfer `id`. A cancelled transfer reports no result, and starting a transfer with
   * an id that is still running replaces it the same way: only the new one reports.
   */
  cancel(id: string): void;
  /**
   * Receives each finished transfer, including those that finished while the app was not
   * running. Returns a function that stops listening.
   */
  onComplete(listener: (result: TransferResult) => void): () => void;
}

/** `transfers` on a native module; without it, starting a transfer throws. */
export function createTransfers(native: NativeTransfers | undefined): BackgroundTransfers {
  const listeners = new Set<(result: TransferResult) => void>();
  // Results that arrive before the app's first listener, such as those kept from a past launch.
  // Native keeps each one durably until a subscriber received it and it is acknowledged, so a
  // headless launch that never subscribes does not lose them.
  let early: TransferResult[] = [];
  const notify = (listener: (result: TransferResult) => void, result: TransferResult) => {
    try {
      listener(result);
    } catch (error) {
      console.error("flyck: transfer completion listener failed.", error);
    }
  };
  const deliver = (result: TransferResult) => {
    for (const listener of listeners) notify(listener, result);
    native?.acknowledge(result.id);
  };
  native?.setListener((result) => {
    if (listeners.size === 0) early.push(result);
    else deliver(result);
  });
  const start = (kind: TransferRequest["kind"], options: TransferOptions, method: string) => {
    if (native === undefined) throw new Error("flyck: background transfers need the native module.");
    if (!/^https?:\/\//i.test(options.url)) throw new Error("transfers: url must start with http:// or https://.");
    const headers = Object.entries(options.headers ?? {});
    native.start({
      id: options.id,
      kind,
      url: options.url,
      file: options.file,
      method,
      headerNames: headers.map(([name]) => name),
      headerValues: headers.map(([, value]) => value),
    });
  };
  return {
    download: (options) => start("download", options, "GET"),
    upload: (options) => start("upload", options, options.method ?? "POST"),
    cancel: (id) => native?.cancel(id),
    onComplete(listener) {
      listeners.add(listener);
      const pending = early;
      early = [];
      for (const result of pending) {
        notify(listener, result);
        native?.acknowledge(result.id);
      }
      return () => void listeners.delete(listener);
    },
  };
}

/** Background transfers, run fully natively by a background `URLSession` and WorkManager. */
export const transfers: BackgroundTransfers = createTransfers(loadHybrid<Transfers>("Transfers"));

import { Android, iOS, type HybridObject } from "nitro-core";

export * from "#nitro/Transfers";

export type TransferKind = "upload" | "download";

/** A transfer the OS runs outside the app: a download into `file`, or an upload of it. */
export interface TransferRequest {
  id: string;
  kind: TransferKind;
  url: string;
  /** An absolute path or `file://` URL; a relative path is inside the app's documents (iOS) or files (Android) folder. */
  file: string;
  /** The HTTP method of an upload. */
  method: string;
  headerNames: string[];
  headerValues: string[];
}

/** How a transfer ended. */
export interface TransferResult {
  id: string;
  kind: TransferKind;
  ok: boolean;
  /** The HTTP status, or 0 when no response arrived. */
  status: number;
  file: string;
  error?: string;
}

/**
 * Background transfers: a background `URLSession` on iOS and WorkManager on Android. Results
 * are kept durably until JavaScript acknowledges them, so those that finished while the app
 * was not running (or during a headless launch with no subscriber) arrive at a later launch.
 */
@Android({
  language: "kotlin",
  implementation: { className: "HybridTransfers" },
})
@iOS({
  language: "swift",
  implementation: { className: "HybridTransfers" },
})
export declare class Transfers extends HybridObject {
  public constructor();
  start(request: TransferRequest): void;
  cancel(id: string): void;
  /** Receives each result, starting with those kept from before. */
  setListener(listener: (result: TransferResult) => void): void;
  /** Forgets the kept results of `id`, once an app subscriber received them. */
  acknowledge(id: string): void;
}

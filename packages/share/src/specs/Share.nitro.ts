import { Android, iOS, type HybridObject } from "nitro-core";

export * from "#nitro/Share";

/** A rectangle in the window, in points: what the iPad popover points at. */
export interface ShareAnchor {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** What the share sheet offers: text, a URL and files, each optional. */
export interface NativeShareRequest {
  /** The sheet's title on Android, and the subject of mail-like targets on both. */
  title?: string;
  message?: string;
  url?: string;
  /** Absolute paths or `file://` URLs. */
  files: string[];
  /** iOS `UIActivity.ActivityType` names to hide, such as `print`; Android has no equivalent. */
  excludedActivities: string[];
  /** iPad: what the popover points at, such as the button that opened it. Phones ignore it. */
  anchor?: ShareAnchor;
}

/** Content another app shared to this one, copied into the app's cache. */
export interface IncomingShare {
  /** Unique per share. */
  id: string;
  /** The shared text: a message or a link. */
  text?: string;
  /** The subject or title the sender gave. */
  subject?: string;
  /** Absolute paths of the shared files, copied into the app's cache. */
  files: string[];
  /** The MIME type of each file, in the same order. */
  mimeTypes: string[];
}

/** How the share sheet ended. */
export interface NativeShareResult {
  /** Whether the user picked a target. Android cannot tell whether the target then finished. */
  completed: boolean;
  /** The chosen target: an iOS activity type, or the Android package it opened. */
  activity?: string;
}

/**
 * The system share sheet: `UIActivityViewController` on iOS and a chooser over `ACTION_SEND` on
 * Android, where files go out as content URIs of the module's own `FileProvider`, limited to the
 * app's files and cache folders.
 */
@Android({
  language: "kotlin",
  implementation: { className: "HybridShare" },
})
@iOS({
  language: "swift",
  implementation: { className: "HybridShare" },
})
export declare class Share extends HybridObject {
  public constructor();
  /** Resolves when the sheet closes; rejects when a file cannot be shared. */
  share(request: NativeShareRequest): Promise<NativeShareResult>;
  /** The share another app sent that has not been taken yet, which this returns once. */
  takeIncoming(): IncomingShare | undefined;
  /** Calls `listener` when another app shares to this one, after its files are copied. */
  setIncomingListener(listener: ((share: IncomingShare) => void) | undefined): void;
}

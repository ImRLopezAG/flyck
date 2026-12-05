// links — begin
import { Android, iOS, type HybridObject } from "nitro-core";

export * from "#nitro/Share";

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
}
// links — end

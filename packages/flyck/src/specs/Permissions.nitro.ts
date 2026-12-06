import { Android, iOS, type HybridObject } from "nitro-core";

export * from "#nitro/Permissions";

/** A permission the app can ask for. `locationAlways` is background location, asked after `location`. */
export type PermissionName =
  | "camera"
  | "microphone"
  | "photos"
  | "contacts"
  | "location"
  | "locationAlways"
  | "notifications";

/**
 * Where a permission stands. `denied` can still be asked for (Android after one refusal),
 * `blocked` can only be changed in Settings (iOS after one answer, Android after two refusals,
 * or a restriction), and `limited` is partial access: selected photos or contacts, or approximate
 * location.
 */
export type PermissionStatus = "granted" | "denied" | "blocked" | "limited" | "undetermined";

/**
 * Status checks and system prompts for camera, microphone, photos, contacts, location and
 * notifications. Notification prompts go through the notifications module so push registration
 * and channels stay in one place; this module reports their status.
 */
@Android({
  language: "kotlin",
  implementation: { className: "HybridPermissions" },
})
@iOS({
  language: "swift",
  implementation: { className: "HybridPermissions" },
})
export declare class Permissions extends HybridObject {
  public constructor();
  /** The current status, without showing a prompt. */
  check(name: PermissionName): Promise<PermissionStatus>;
  /** Shows the system prompt when the status is `undetermined` or `denied`; resolves to the status after it. */
  request(name: PermissionName): Promise<PermissionStatus>;
  /** Opens the app's page in the system Settings. */
  openSettings(): Promise<void>;
}

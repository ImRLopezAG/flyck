import { Platform } from "nitro-ui-core";

/**
 * An icon per platform: an SF Symbol name on iOS, a drawable resource name (such as a Material
 * Symbol vector) on Android. The drawable is looked up by name, so a release build that shrinks
 * resources needs it listed in a `tools:keep` resource file.
 */
export interface PlatformIcon {
  ios?: string;
  android?: string;
}

/** The platform's name for an icon, or undefined when it has none. */
export function iconName(icon: string | PlatformIcon | undefined): string | undefined {
  if (icon === undefined || typeof icon === "string") return icon;
  return Platform.OS === "ios" ? icon.ios : icon.android;
}

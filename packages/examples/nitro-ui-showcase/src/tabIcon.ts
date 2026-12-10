import { Platform } from "nitro-ui-core";
import type { TabBarIcon, TabBarSymbol } from "nitro-ui-navigation";
import type { ImageLoader } from "nitro-ui-renderer/hybrids";

/** An SF Symbol on iOS and the bundled SVG on Android, as upstream picks them. */
export function tabIcon(sfSymbol: TabBarSymbol["sfSymbol"], svg: ImageLoader): TabBarIcon {
  return Platform.OS === "ios" ? { sfSymbol } : svg;
}

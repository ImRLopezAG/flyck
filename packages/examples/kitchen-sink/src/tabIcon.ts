import { Platform } from "nitro-ui-core";
import type { TabBarIcon, TabBarSymbol } from "nitro-ui-navigation";
import { ImageFactory } from "nitro-ui-renderer/hybrids";

/**
 * A tab's icon: an SF Symbol on iOS, and on Android a Material vector drawable from
 * `android/app/src/main/res/drawable`. Call it from a `screen` function, so Android loads the
 * drawable when the tab renders rather than when the route module loads.
 */
export function tabIcon(sfSymbol: TabBarSymbol["sfSymbol"], drawable: string): TabBarIcon {
  return Platform.OS === "ios" ? { sfSymbol } : ImageFactory.loadFromResources(drawable);
}

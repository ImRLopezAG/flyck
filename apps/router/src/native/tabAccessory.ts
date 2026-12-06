import { createContext, useContext } from "react";

/** Where the tab bar's accessory sits: `inline` beside the minimised iOS 26 tab bar, or `expanded` above it. */
export type TabAccessoryPlacement = "inline" | "expanded";

/** Filled by the tab navigator around its accessory slot. */
export const TabAccessoryPlacementContext = createContext<TabAccessoryPlacement>("expanded");

/**
 * Where the tab bar's accessory sits, read inside the accessory slot: `inline` beside the minimised
 * iOS 26 tab bar, with room for one line, or `expanded` above it. Always `expanded` before iOS 26,
 * on Android, and outside an accessory.
 */
export function useTabAccessoryPlacement(): TabAccessoryPlacement {
  return useContext(TabAccessoryPlacementContext);
}

import { ColorPicker, ControlGroup, DisclosureGroup, Gauge, Overlay, Popover, SwipeActions } from "nitro-router/ui/ios";

declare const Platform: { OS: "ios" | "android" };
declare const which: number;

// Uses every iOS-only component; `Platform.OS` is inlined, so a guarded build keeps none of them.
export function IosSet() {
  if (Platform.OS !== "ios") return null;
  const all = [ColorPicker, ControlGroup, DisclosureGroup, Gauge, Overlay, Popover, SwipeActions];
  const Component = all[which]!;
  return <Component />;
}

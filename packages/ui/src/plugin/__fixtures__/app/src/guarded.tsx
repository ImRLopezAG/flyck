import { GlassBadge } from "@flyck/ui/ios";

declare const Platform: { OS: "ios" | "android" };

export function Badge() {
  if (Platform.OS === "ios") return <GlassBadge />;
  return null;
}

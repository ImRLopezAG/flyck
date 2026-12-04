import { GlassBadge } from "nitro-router/ui/ios";

declare const Platform: { OS: "ios" | "android" };

export function Badge() {
  if (Platform.OS === "ios") return <GlassBadge />;
  return null;
}

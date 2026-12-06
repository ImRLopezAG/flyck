import { Text } from "nitro-ui-renderer";

// iOS-only under the ignored modules/ folder: Android resolves PlatformBadge.android.tsx, and
// neither file is ever a route or a not-found stub.
export function PlatformBadge() {
  return <Text>Badge: iOS</Text>;
}

import { useMemo } from "react";
import { TapGestureRecognizer, Text, View } from "nitro-ui-renderer";
import type { PermissionName } from "./api";
import type { PermissionComponentProps } from "./gate";
const CENTER = { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 } as const;
// permissions — begin
const PERMISSION_LABELS: Record<PermissionName, string> = {
  camera: "the camera",
  microphone: "the microphone",
  photos: "your photos",
  contacts: "your contacts",
  location: "your location",
  locationAlways: "your location in the background",
  notifications: "notifications",
  bluetooth: "Bluetooth",
};

/**
 * Shown by a route whose `permissions` are missing, unless it or a route above sets a
 * `permissionComponent`. It names the permission, then asks, or opens Settings when blocked.
 */
export function DefaultPermission({ permission, status, request, openSettings }: PermissionComponentProps) {
  const blocked = status === "blocked";
  const press = useMemo(() => {
    const gesture = new TapGestureRecognizer();
    gesture.onTap = () => void (blocked ? openSettings() : request());
    return [gesture];
  }, [blocked, request, openSettings]);
  return (
    <View layout={CENTER}>
      <Text fontSize={20} color={0x8e8e93ff}>
        {`This screen needs ${PERMISSION_LABELS[permission]}`}
      </Text>
      <Text color={0x8e8e93ff}>
        {blocked ? "It is turned off for this app. You can turn it on in Settings." : "Allow it to continue."}
      </Text>
      <View
        gestureRecognizers={press}
        style={{ background: 0x2f6fedff, cornerRadius: 10 }}
        layout={{ marginTop: 16, paddingVertical: 10, paddingHorizontal: 14 }}
      >
        <Text color={0xffffffff}>{blocked ? "Open Settings" : "Continue"}</Text>
      </View>
    </View>
  );
}
// permissions — end

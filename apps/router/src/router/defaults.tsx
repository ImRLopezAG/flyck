import { useMemo } from "react";
import { TapGestureRecognizer, Text, useColorScheme, View } from "nitro-ui-renderer";
import { useOptionalTheme } from "../theme/useTheme";
// permissions — begin
import type { PermissionName } from "../permissions/api";
import type { PermissionComponentProps } from "../permissions/gate";
// permissions — end

const CENTER = { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 } as const;

/**
 * The screen colours of the built-in screens: the app theme's, or the system's own light or dark
 * ones, so a screen shown before or outside any navigator still follows dark mode.
 */
function useScreenColors() {
  const theme = useOptionalTheme();
  const dark = useColorScheme() === "dark";
  return {
    background: theme?.colors.background ?? (dark ? 0x000000ff : 0xffffffff),
    error: theme?.colors.notification ?? (dark ? 0xff453aff : 0xd02020ff),
    secondary: dark ? 0x98989fff : 0x8e8e93ff,
  };
}

/** Shown while a screen's route data loads, unless the route or router sets its own. */
export function DefaultPending() {
  return (
    <View layout={CENTER}>
      <Text color={0x8e8e93ff}>Loading…</Text>
    </View>
  );
}

/** Shown when a route throws, unless the route, `__root` or router sets its own. */
export function DefaultError({ error }: { error: unknown }) {
  const message = error instanceof Error ? error.message : String(error);
  const colors = useScreenColors();
  return (
    <View layout={CENTER} style={{ background: colors.background }}>
      <Text fontSize={20} color={colors.error}>
        Something went wrong
      </Text>
      <Text color={colors.secondary}>{message}</Text>
    </View>
  );
}

/** Shown for an unmatched URL or a thrown `notFound()`, unless a closer route sets its own. */
export function DefaultNotFound() {
  const colors = useScreenColors();
  return (
    <View layout={CENTER} style={{ background: colors.background }}>
      <Text fontSize={20} color={colors.secondary}>
        Not found
      </Text>
    </View>
  );
}

/** Shown by a route set to `offline: 'block'` while the device is offline, unless it sets its own. */
export function DefaultOffline() {
  return (
    <View layout={CENTER}>
      <Text fontSize={20} color={0x8e8e93ff}>
        You are offline
      </Text>
      <Text color={0x8e8e93ff}>This screen needs the network and loads again when it returns.</Text>
    </View>
  );
}

// permissions — begin
const PERMISSION_LABELS: Record<PermissionName, string> = {
  camera: "the camera",
  microphone: "the microphone",
  photos: "your photos",
  contacts: "your contacts",
  location: "your location",
  locationAlways: "your location in the background",
  notifications: "notifications",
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

import { Text, useColorScheme, View } from "nitro-ui-renderer";
import { useOptionalTheme } from "../extensions/presentation";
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
      <Text color={0x8e8e93ff} numberOfLines={1} iosRenderer="core-text">
        Loading…
      </Text>
    </View>
  );
}

/** Shown when a route throws, unless the route, `__root` or router sets its own. */
export function DefaultError({ error }: { error: unknown }) {
  const message = error instanceof Error ? error.message : String(error);
  const colors = useScreenColors();
  return (
    <View layout={CENTER} style={{ background: colors.background }}>
      <Text fontSize={20} color={colors.error} numberOfLines={1} iosRenderer="core-text">
        Something went wrong
      </Text>
      {/* An error message can wrap. */}
      <Text color={colors.secondary} iosRenderer="label">
        {message}
      </Text>
    </View>
  );
}

/** Shown for an unmatched URL or a thrown `notFound()`, unless a closer route sets its own. */
export function DefaultNotFound() {
  const colors = useScreenColors();
  return (
    <View layout={CENTER} style={{ background: colors.background }}>
      <Text fontSize={20} color={colors.secondary} numberOfLines={1} iosRenderer="core-text">
        Not found
      </Text>
    </View>
  );
}

/** Shown by a route set to `offline: 'block'` while the device is offline, unless it sets its own. */
export function DefaultOffline() {
  return (
    <View layout={CENTER}>
      <Text fontSize={20} color={0x8e8e93ff} numberOfLines={1} iosRenderer="core-text">
        You are offline
      </Text>
      <Text color={0x8e8e93ff} iosRenderer="label">
        This screen needs the network and loads again when it returns.
      </Text>
    </View>
  );
}

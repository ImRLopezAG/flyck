import type { ReactNode } from "react";
import { Platform } from "nitro-ui-core";
import { useNetwork } from "nitro-router/state";
import { Text, useSafeAreaInsets, View } from "nitro-ui-renderer";
import { useOutboxCounts } from "./outbox";

/**
 * Screen content starts below the native navigation bar, which overlaps it otherwise. It grows
 * from its content's height rather than from zero, so it also works inside a scroll view, which
 * has no height for `flex: 1` to fill.
 */
export function Screen({ children, scrolls = false }: { children: ReactNode; scrolls?: boolean }) {
  const insets = useSafeAreaInsets();
  // Inside a scroll view, UIKit already insets the content below the iOS navigation bar.
  const top = scrolls && Platform.OS === "ios" ? 0 : insets.top;
  return <View layout={{ flexGrow: 1, paddingTop: top + 8, paddingHorizontal: 16, gap: 8 }}>{children}</View>;
}

/** "Offline" and the outbox size while anything waits; nothing while online with an empty outbox. */
export function ConnectionBanner() {
  const network = useNetwork();
  const { pending, failed } = useOutboxCounts();
  if (network.isConnected && pending === 0 && failed === 0) return null;
  const parts = [
    network.isConnected ? "Online" : "Offline",
    pending > 0 ? `${pending} waiting in the outbox` : undefined,
    failed > 0 ? `${failed} failed` : undefined,
  ].filter(Boolean);
  return (
    <View layout={{ padding: 8 }} style={{ background: network.isConnected ? "#1b5e20" : "#6d4c41", cornerRadius: 8 }}>
      <Text color="#ffffff">{parts.join(" · ")}</Text>
    </View>
  );
}

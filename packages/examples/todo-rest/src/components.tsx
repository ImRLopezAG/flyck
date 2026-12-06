import type { ReactNode } from "react";
import { Platform } from "nitro-ui-core";
import { useScaledFontSize, useTheme } from "nitro-router";
import { Button, Form, Icon, ProgressView, ScrollView } from "nitro-router/ui";
import { ScrollViewContent, Text, useSafeAreaInsets, View } from "nitro-ui-renderer";
import type { SyncLine } from "./logic";

/** A scrolling grouped page that starts below the native bar. Its sections sit on the system grouped background. */
export function Page({ children, onRefresh }: { children: ReactNode; onRefresh?: () => Promise<unknown> }) {
  const insets = useSafeAreaInsets();
  // UIKit already insets an iOS scroll view below the navigation bar; Android does not.
  const top = Platform.OS === "ios" ? 0 : insets.top;
  return (
    <ScrollView layout={{ flex: 1 }} {...(onRefresh === undefined ? {} : { onRefresh })}>
      <ScrollViewContent>
        <Form layout={{ paddingTop: top + 16, paddingBottom: insets.bottom + 96, minHeight: "100%" }}>{children}</Form>
      </ScrollViewContent>
    </ScrollView>
  );
}

/** A centred message, not scrolling, for a list with nothing to show: a symbol, a title and one quiet line. */
export function EmptyState({
  icon,
  title,
  text,
  inPage = false,
}: {
  icon: { ios: string; android: string };
  title: string;
  text?: string;
  /** Inside a scrolling page, which already insets the content: sits near the top instead of centring. */
  inPage?: boolean;
}) {
  const scaled = useScaledFontSize();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View
      layout={
        inPage
          ? { alignItems: "center", gap: 8, paddingHorizontal: 32, paddingTop: 72 }
          : {
              flex: 1,
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
              paddingHorizontal: 32,
              paddingBottom: insets.bottom + 80,
            }
      }
    >
      <Icon icon={icon} size={56} color={colors.text} style={{ opacity: 0.35 }} />
      <Text fontSize={scaled(22)} fontWeight="bold" textAlign="center">
        {title}
      </Text>
      {text === undefined ? null : (
        <Text fontSize={scaled(15)} textAlign="center" style={{ opacity: 0.6 }}>
          {text}
        </Text>
      )}
    </View>
  );
}

/**
 * The one quiet line under a list. Its row keeps its height in every state, so the list does not
 * jump when changes start or finish syncing. A failure shows the line in the error colour with a
 * tap target that retries.
 */
export function SyncFooter({ line, onRetry }: { line: SyncLine; onRetry: () => void }) {
  const scaled = useScaledFontSize();
  const { colors } = useTheme();
  const inset = { minHeight: 28, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16 } as const;
  if (line.kind === "hidden") return <View layout={inset} />;
  if (line.kind === "failed")
    return (
      // The text button brings its own inset on Android, so the glyph needs no gap there.
      <View layout={{ ...inset, gap: Platform.OS === "ios" ? 8 : 0 }}>
        <Icon
          icon={{ ios: "exclamationmark.triangle", android: "ic_error_outline" }}
          size={16}
          color={colors.notification}
        />
        <Button
          title={line.text}
          role="destructive"
          size="small"
          ios={{ variant: "plain" }}
          android={{ variant: "text" }}
          onPress={onRetry}
        />
      </View>
    );
  return (
    <View layout={inset}>
      {line.kind === "syncing" ? (
        <ProgressView ios={{ variant: "circular" }} color={colors.secondaryText} layout={{ width: 16, height: 16 }} />
      ) : (
        <Icon icon={{ ios: "icloud.slash", android: "ic_cloud_off" }} size={16} style={{ opacity: 0.6 }} />
      )}
      <Text fontSize={scaled(13)} style={{ opacity: 0.6 }}>
        {line.text}
      </Text>
    </View>
  );
}

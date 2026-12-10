import { Text, useColorScheme, View } from "nitro-ui-renderer";
import { createElement, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { extensionRegistry } from "flyck/kit";
import type { BiometricLock } from "./createLock";

/** The retry button: `@flyck/ui`'s native `Button`, which its registration provides. */
type RetryButton = (props: { title: string; disabled?: boolean; onPress: () => void }) => ReactNode;

const FILL = { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 } as const;

/** The lock's status and whether a prompt is showing, re-rendering on each change. */
export function useLockState(lock: BiometricLock) {
  const [subscribe] = useState(() => (changed: () => void) => lock.subscribe(changed));
  const status = useSyncExternalStore(subscribe, () => lock.status());
  const unlocking = useSyncExternalStore(subscribe, () => lock.unlocking());
  return { status, unlocking };
}

/**
 * The built-in lock screen: an opaque layer above every navigator while the app is locked,
 * with a retry action. Sheets, modals and toasts sit above the app's views, so the same screen
 * also shows natively above all of them. Protected screens never load under it on cold start; after a return
 * from the background it covers the screen that was showing, which shows again on unlock.
 */
export function LockScreen({
  lock,
  title = "Locked",
  retry = "Unlock",
}: {
  lock: BiometricLock;
  title?: string;
  retry?: string;
}) {
  const { status, unlocking } = useLockState(lock);
  const dark = useColorScheme() === "dark";
  useEffect(() => {
    if (status === "locked") lock.presented({ title, action: retry, dark });
  }, [lock, status, title, retry, dark]);
  if (status !== "locked") return null;
  return (
    <View
      layout={{ ...FILL, alignItems: "center", justifyContent: "center", padding: 24 }}
      style={{ background: dark ? "#000000" : "#FFFFFF" }}
    >
      <Text
        fontSize={22}
        fontWeight="semibold"
        color={dark ? "#FFFFFF" : "#000000"}
        numberOfLines={1}
        iosRenderer="core-text"
      >
        {title}
      </Text>
      <View layout={{ height: 24 }} />
      {button(retry, unlocking, () => void lock.unlock())}
    </View>
  );
}

function button(title: string, disabled: boolean, onPress: () => void): ReactNode {
  const Button = extensionRegistry.service<RetryButton>("button");
  // flyck ships with @flyck/ui; without it only the native lock cover's own action can retry.
  if (Button === undefined) return null;
  return createElement(Button, { title, disabled, onPress });
}

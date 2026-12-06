import { FloatingActionButton } from "nitro-router/ui/android";
import { useSafeAreaInsets } from "nitro-ui-renderer";

/** The floating action button that starts a note, above the gesture bar at the bottom right. */
export function ComposeButton({ onPress }: { onPress: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <FloatingActionButton
      icon="ic_add"
      accessibilityLabel="New note"
      onPress={onPress}
      layout={{ position: "absolute", right: 16 + insets.right, bottom: 16 + insets.bottom }}
    />
  );
}

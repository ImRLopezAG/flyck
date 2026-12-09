import { useRouter } from "flyck";
import { FloatingActionButton } from "@flyck/ui/android";

/**
 * Material's new-chat action: a FAB at the bottom end of the chat list, as messengers on Android
 * place it, in place of the iOS bar's prominent "+".
 */
export function NewChatFab() {
  const router = useRouter();
  return (
    <FloatingActionButton
      icon="ic_chat"
      accessibilityLabel="New chat"
      onPress={() => void router.navigate({ to: "/new-chat" })}
      layout={{ position: "absolute", right: 16, bottom: 16 }}
    />
  );
}

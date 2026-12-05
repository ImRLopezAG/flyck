import { useState } from "react";
import { createFileRoute } from "nitro-router";
import { requestPermission, schedule } from "nitro-router/notifications";
import { toast } from "nitro-router/ui";
import { Text } from "../../components/Text";
import { Button } from "../../components/Button";
import { Screen } from "../../components/Screen";

/** Replies received through the notification's reply action, newest last. */
const replies: string[] = [];

// Device checks for foreground notifications and replies. `myapp://chats/1` opens chat 1. A
// notification for the open chat stays silent; one for another chat shows a banner.
export const Route = createFileRoute("/chats/$id")({
  screen: ({ params }) => ({ title: `Chat ${params.id}` }),
  notification: {
    foreground: ({ notification, params }) =>
      notification.url?.endsWith(`/chats/${params.id}`) === true ? "none" : "banner",
    onAction: ({ action, text, params }) => {
      replies.push(`chat ${params.id} ${action}: ${text ?? ""}`);
      toast.success({ title: `Reply sent to chat ${params.id}`, position: "bottom" });
    },
  },
  component: function Chat() {
    const { id } = Route.useParams();
    const [, refresh] = useState(0);
    const notify = (chat: string, reply = false) =>
      void schedule({
        title: `Chat ${chat}`,
        body: reply ? "Reply from the notification" : "New message",
        to: "/chats/$id",
        params: { id: chat },
        trigger: { seconds: 5 },
        ...(reply ? { actions: [{ id: "reply", title: "Reply", textInput: { placeholder: "Message" } }] } : {}),
      });
    return (
      <Screen>
        <Text>{`chat ${id}`}</Text>
        <Button label="Allow notifications" onPress={() => void requestPermission()} />
        <Text>{`replies: ${replies.join(" | ") || "none"}`}</Text>
        <Button label="Notify this chat in 5 s" onPress={() => notify(id)} />
        <Button label="Notify chat 7 in 5 s" onPress={() => notify("7")} />
        <Button label="Notify with a reply action in 5 s" onPress={() => notify(id, true)} />
        <Button
          label="Bottom success toast"
          onPress={() => toast.success({ title: "Message sent", position: "bottom" })}
        />
        <Button label="Refresh replies" onPress={() => refresh((count) => count + 1)} />
      </Screen>
    );
  },
});

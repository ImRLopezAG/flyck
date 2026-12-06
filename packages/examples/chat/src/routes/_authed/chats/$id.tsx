import { useEffect } from "react";
import { createFileRoute, useRouter } from "nitro-router";
import { useRouteForm } from "nitro-router/form";
import { share } from "nitro-router/share";
import { Button, HStack, ScrollView, TextField, toast } from "nitro-router/ui";
import { ScrollViewContent, useSafeAreaInsets, View } from "nitro-ui-renderer";
import { Text } from "../../../Text";
import { fetchMessages } from "../../../api";
import { ConnectionBanner, Screen } from "../../../components";
import { foregroundFor } from "../../../logic";
import { onDelivered, sendMessage, useOutbox } from "../../../outbox";

// One conversation. `chat://chats/2` and `https://chat.example.com/chats/2` open it; signed out,
// they go through login and come back here. While it is open, a notification about this chat
// stays silent and one about another chat shows a banner. A notification's reply action sends
// the typed text through the outbox.
export const Route = createFileRoute("/_authed/chats/$id")({
  linking: { universal: true },
  loader: ({ params }) => fetchMessages(params.id),
  offline: "cache",
  // A conversation reads full height, as in messaging apps: the tab bar hides while it shows.
  screen: ({ params }) => ({
    title: `Chat ${params.id}`,
    tabBarHidden: true,
    headerRightItems: [
      {
        title: "Share",
        icon: "square.and.arrow.up",
        android: { icon: "ic_share" },
        onPress: () =>
          void share({
            to: "/chats/$id",
            params: { id: params.id },
            title: `Chat ${params.id}`,
          }).catch(() => {}),
      },
    ],
  }),
  keyboard: { avoid: "inset", dismissOnScroll: "interactive" },
  notification: {
    foreground: ({ notification, params }) => foregroundFor(notification.url, params.id),
    onAction: ({ action, text, params }) => {
      if (action !== "reply" || text === undefined || text.trim() === "") return;
      sendMessage(params.id, text.trim());
      toast({ title: `Reply sent to chat ${params.id}`, position: "bottom" });
    },
  },
  component: function ChatScreen() {
    const { id } = Route.useParams();
    const messages = Route.useLoaderData();
    const waiting = useOutbox(id);
    const router = useRouter();
    // Reload when one of this chat's messages reaches the server, including outbox replays.
    useEffect(
      () =>
        onDelivered((message) => {
          if (message.chatId === id) void router.invalidate();
        }),
      [id, router],
    );
    const form = useRouteForm({
      defaultValues: { text: "" },
      onSubmit: ({ value, formApi }) => {
        const text = value.text.trim();
        if (text === "") return;
        sendMessage(id, text);
        formApi.reset();
      },
    });
    // With the tab bar hidden, the composer clears the home indicator or gesture bar itself.
    const insets = useSafeAreaInsets();
    return (
      <View layout={{ flex: 1 }}>
        <ScrollView layout={{ flex: 1 }}>
          <ScrollViewContent>
            <Screen scrolls>
              <ConnectionBanner />
              {messages.map((message) => (
                <Text key={message.id}>{`${message.from}: ${message.text}`}</Text>
              ))}
              {waiting.map((text, index) => (
                <Text key={`outbox-${index}`} color="#8e8e93">{`you (waiting): ${text}`}</Text>
              ))}
            </Screen>
          </ScrollViewContent>
        </ScrollView>
        <HStack spacing={8} layout={{ padding: 12, paddingBottom: 12 + insets.bottom, alignItems: "center" }}>
          <form.Field name="text">
            {(field) => (
              <TextField
                value={field.state.value}
                onChangeText={field.handleChange}
                placeholder="Message"
                returnKeyType="send"
                onSubmit={() => void form.handleSubmit()}
                layout={{ flex: 1 }}
              />
            )}
          </form.Field>
          <Button title="Send" onPress={() => void form.handleSubmit()} />
        </HStack>
      </View>
    );
  },
});

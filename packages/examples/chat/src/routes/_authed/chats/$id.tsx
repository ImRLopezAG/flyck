import { useEffect } from "react";
import { Platform } from "nitro-ui-core";
import { createFileRoute, useRouter, useTheme } from "nitro-router";
import { auth } from "../../../auth";
import { useRouteForm } from "nitro-router/form";
import { share } from "nitro-router/share";
import { HStack, IconButton, ScrollView, TextField, toast } from "nitro-router/ui";
import { ScrollViewContent, Text, useSafeAreaInsets, View } from "nitro-ui-renderer";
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
    const { colors } = useTheme();
    const me = (auth.state().user as { id?: string } | null)?.id;
    return (
      <View layout={{ flex: 1 }}>
        <ScrollView layout={{ flex: 1 }}>
          <ScrollViewContent>
            <Screen scrolls>
              <ConnectionBanner />
              {messages.map((message) => (
                <Bubble key={message.id} text={message.text} mine={message.from === me} sender={message.from} />
              ))}
              {waiting.map((text, index) => (
                <Bubble key={`outbox-${index}`} text={text} mine waiting />
              ))}
            </Screen>
          </ScrollViewContent>
        </ScrollView>
        {/* The send button stays level with the last line as the field grows to four lines. */}
        <HStack spacing={8} layout={{ padding: 8, paddingBottom: 8 + insets.bottom, alignItems: "flex-end" }}>
          <View
            layout={{
              flex: 1,
              paddingHorizontal: Platform.OS === "ios" ? 12 : 16,
              justifyContent: "center",
              minHeight: 40,
            }}
            style={{ background: colors.card, cornerRadius: Platform.OS === "ios" ? 20 : 28 }}
          >
            <form.Field name="text">
              {(field) => (
                <TextField
                  value={field.state.value}
                  onChangeText={field.handleChange}
                  placeholder="Message"
                  multiline={{ maxLines: 4 }}
                  borderless
                  autoCapitalize="sentences"
                />
              )}
            </form.Field>
          </View>
          <form.Subscribe selector={(state) => state.values.text.trim() !== ""}>
            {(canSend) =>
              // The send button shows once there is something to send, as in Messages.
              !canSend ? null : (
                <IconButton
                  title="Send"
                  icon="arrow.up"
                  layout={{ width: 36, height: 36, minWidth: 36, minHeight: 36 }}
                  ios={{ variant: "prominent", size: "small" }}
                  android={{ icon: "ic_nitro_router_send", variant: "filled" }}
                  onPress={() => void form.handleSubmit()}
                />
              )
            }
          </form.Subscribe>
        </HStack>
      </View>
    );
  },
});

/** A message bubble: yours on the trailing side in the accent colour, others' on the leading side. */
function Bubble({ text, mine, sender, waiting }: { text: string; mine: boolean; sender?: string; waiting?: boolean }) {
  const { colors } = useTheme();
  const fill = mine ? colors.primary : colors.card;
  return (
    <View layout={{ alignItems: mine ? "flex-end" : "flex-start", gap: 2 }}>
      {mine || sender === undefined ? null : (
        <Text fontSize={12} color={colors.border} layout={{ paddingHorizontal: 12 }}>
          {sender}
        </Text>
      )}
      <View
        layout={{ maxWidth: "78%", paddingHorizontal: 12, paddingVertical: 8 }}
        style={{ background: fill, cornerRadius: 18, opacity: waiting === true ? 0.6 : 1 }}
      >
        <Text fontSize={17} {...(mine ? { color: contrasting(fill) } : {})}>
          {text}
        </Text>
      </View>
      {waiting === true ? (
        <Text fontSize={12} color={colors.border} layout={{ paddingHorizontal: 12 }}>
          Waiting to send
        </Text>
      ) : null}
    </View>
  );
}

/** White or black, whichever reads better on a 0xRRGGBBAA or #RRGGBB colour. */
function contrasting(color: string | number): string {
  const rgb = typeof color === "number" ? color >>> 8 : Number.parseInt(color.replace("#", "").slice(0, 6), 16);
  const channel = (shift: number) => {
    const value = ((rgb >> shift) & 0xff) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * channel(16) + 0.7152 * channel(8) + 0.0722 * channel(0);
  return luminance > 0.5 ? "#000000" : "#FFFFFF";
}

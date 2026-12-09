import { Platform } from "nitro-ui-core";
import { useT } from "@flyck/i18n";
import { createFileRoute, useRouter } from "flyck";
import { Form, ListItem, Section } from "@flyck/ui";
import { ScrollView, ScrollViewContent } from "nitro-ui-renderer";
import { useEffect } from "react";
import { signedIn } from "../app/guard";
import { clearIncomingShare, useIncomingShare } from "../app/incoming";
import { useChats } from "../app/store";
import { Avatar } from "../app/ui";
import { chatFor, send } from "../chat/conversation";

// "Share to…": what another app shared, and the chats to send it to. Picking one sends it through
// the outbox and opens the conversation.
export const Route = createFileRoute("/share-to")({
  middleware: [signedIn],
  presentation: "modal",
  screen: ({ t }) => ({
    title: t("Share to…"),
    // Android's full-screen dialog has its own close button; the iOS sheet needs one.
    ...(Platform.OS === "ios"
      ? { headerLeftItems: [{ title: t("Cancel"), ios: { systemItem: "cancel" as const }, to: "/chats" as const }] }
      : {}),
  }),
  component: function ShareTo() {
    const t = useT();
    const router = useRouter();
    const incoming = useIncomingShare();
    // Closing the screen, by Cancel or a swipe, drops the share.
    useEffect(() => clearIncomingShare, []);
    const chats = useChats().filter((chat) => !chat.archived);
    const text = [incoming?.subject, incoming?.text].filter((part) => part !== undefined && part !== "").join("\n");
    const pick = (chatId: string) => {
      if (text !== "") send(chatFor(chatId), chatId, text);
      clearIncomingShare();
      router.history.replace(`/chats/${chatId}`);
    };
    return (
      <ScrollView>
        <ScrollViewContent>
          <Form>
            <Section header={t("Shared with Flyck Chat")}>
              {incoming === undefined ? (
                <ListItem title={t("Nothing to share")} dimmed />
              ) : (
                <>
                  {text === "" ? null : <ListItem title={text} titleLines={3} />}
                  {incoming.files.length === 0 ? null : (
                    <ListItem
                      title={t("{count, plural, one {# file} other {# files}}", { count: incoming.files.length })}
                      icon={{ ios: "photo.on.rectangle" }}
                    />
                  )}
                </>
              )}
            </Section>
            <Section header={t("Send to")}>
              {chats.map((chat) => (
                <ListItem
                  key={chat.id}
                  title={chat.title}
                  leading={<Avatar image={chat.avatar} size={40} />}
                  {...(incoming === undefined ? { dimmed: true } : { onPress: () => pick(chat.id) })}
                />
              ))}
            </Section>
          </Form>
        </ScrollViewContent>
      </ScrollView>
    );
  },
});

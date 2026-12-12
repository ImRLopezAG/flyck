import { Platform } from "nitro-ui-core";
import { useT } from "@flyck/i18n";
import { createFileRoute, useRouter } from "flyck";
import { Form, ListItem, Section } from "@flyck/ui";
import { ScrollView, ScrollViewContent } from "nitro-ui-renderer";
import { useEffect } from "react";
import { signedIn } from "./modules/helpers/guard";
import { clearIncomingShare, useIncomingShare } from "./modules/store/incoming";
import { useChats } from "../lib/store";
import { Avatar } from "../components/ui";
import { chatFor, send, sendPicked } from "./modules/helpers/conversation";
import type { PickedMedia } from "flyck/device";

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
    // Shared photos and videos upload into the chat like picked ones; other files are not sent.
    const media: PickedMedia[] = (incoming?.files ?? []).flatMap((path, index) => {
      const mimeType = incoming?.mimeTypes[index] ?? "";
      const type = mimeType.startsWith("video/") ? "video" : mimeType.startsWith("image/") ? "image" : undefined;
      if (type === undefined) return [];
      return [{ uri: path, type, width: 0, height: 0, mimeType, fileName: path.split("/").pop() ?? "" }];
    });
    const words = { title: t("Sending to Flyck Chat"), photo: t("Uploading a photo"), video: t("Uploading a video") };
    const pick = (chatId: string) => {
      if (text !== "") send(chatFor(chatId), chatId, text);
      if (media.length > 0) sendPicked(chatFor(chatId), chatId, media, words);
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

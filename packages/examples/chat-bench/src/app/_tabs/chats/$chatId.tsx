import { clearConversation } from "@flyck/notifications";
import { useEffect } from "react";
import { usePreferences } from "../../../lib/preferences";
import { useT } from "@flyck/i18n";
import { createFileRoute, notFound } from "flyck";
import { chatFor, send } from "../../modules/helpers/conversation";
import {
  ConversationScreen,
  ConversationTitle,
  type ConversationPeer,
} from "./$chatId/modules/components/conversation-screen";
import { findChat } from "../../../lib/store";
import { person } from "../../../lib/directory";

/** The header's subtitle words, translated where they are shown. */
interface PresenceWords {
  online: string;
  lastSeen: string;
}

function peerOf(chatId: string, words: PresenceWords): ConversationPeer {
  const summary = findChat(chatId)!;
  const subtitle =
    summary.kind === "group"
      ? summary.members.map((id) => person(id)?.name.split(" ")[0]).join(", ")
      : summary.benchmark === true
        ? words.online
        : words.lastSeen;
  const hasStatus = summary.kind === "direct" && person(chatId)?.hasUpdate === true;
  return { id: chatId, title: summary.title, subtitle, avatar: summary.avatar, hasStatus };
}

// A conversation. `chatbench://chats/maya` opens the 10,000-message benchmark chat. The native
// bar shows the back button (a round Liquid Glass button on iOS 26, as it has no title), the
// avatar and name as its title view, which opens contact info, and the video and voice call
// buttons sharing one capsule (`group`). Android shows the same in its Material top app bar.
// The route pads the screen by the keyboard's height, so the composer rides on the keyboard.
export const Route = createFileRoute("/_tabs/chats/$chatId")({
  beforeLoad: ({ params }) => {
    if (findChat(params.chatId) === undefined) throw notFound();
  },
  screen: ({ params, t }) => ({
    title: findChat(params.chatId)?.title ?? "",
    headerTitle: () => (
      <ConversationTitle peer={peerOf(params.chatId, { online: t("online"), lastSeen: t("last seen recently") })} />
    ),
    headerBackTitle: "",
    headerRightItems: [
      {
        title: t("Video call"),
        ios: { icon: "video" },
        android: { icon: "ic_videocam" },
        group: "calls",
        onPress: () => {},
      },
      {
        title: t("Voice call"),
        ios: { icon: "phone" },
        android: { icon: "ic_tab_calls" },
        group: "calls",
        onPress: () => {},
      },
    ],
    tabBarHidden: true,
  }),
  keyboard: { avoid: "inset", dismissOnScroll: "interactive" },
  notification: {
    // This chat's own notifications stay quiet while it is open; others show as a toast.
    foreground: ({ params, notification }) =>
      notification.url?.endsWith(`/chats/${params.chatId}`) === true ? "none" : "toast",
    // A reply typed in the notification goes out through the outbox, as from the composer; once
    // it returns, the notification shows the reply as the user's message.
    onAction: ({ action, text, params }) => {
      if (action === "reply" && text !== undefined && text.trim() !== "")
        send(chatFor(params.chatId), params.chatId, text);
    },
  },
  component: function Conversation() {
    const { chatId } = Route.useParams();
    const t = useT();
    // Opening the chat reads its messages, so its notification goes.
    useEffect(() => clearConversation(chatId), [chatId]);
    // A new font size starts the conversation over at the new size (see chat/conversation.ts).
    usePreferences((preferences) => preferences.fontSize);
    const peer = peerOf(chatId, { online: t("online"), lastSeen: t("last seen recently") });
    return <ConversationScreen chat={chatFor(chatId)} peer={peer} />;
  },
});

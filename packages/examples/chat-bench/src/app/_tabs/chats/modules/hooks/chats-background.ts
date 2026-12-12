import { useT } from "@flyck/i18n";
import { useEffect, useRef } from "react";
import { provideChatSender } from "../../../../modules/helpers/send-to-chat";
import { appRuntime } from "../../../../modules/helpers/runtime";
import { chatFor, send, sendPicked } from "../helpers/conversation";
import { startIncomingMessages } from "../helpers/incoming-messages";
// Loaded with the app, not with the first conversation: the outbox registers its send handler
// when it loads, and sends left queued from before the app was closed replay through it.
import "../store/outbox";

// What the chats do while the user is anywhere in the app. The root's effects call this hook:
// the root's one import from a feature's subtree, which scripts/module-ownership.ts names as
// the sanctioned entry.

// "Share to…" and the attach sheet send through this, without importing the conversation.
provideChatSender({
  text: (chatId, text) => send(chatFor(chatId), chatId, text),
  media: (chatId, picked, words) => sendPicked(chatFor(chatId), chatId, picked, words),
});

/**
 * While the user is signed in, simulates messages arriving in the other chats, with their
 * unread counts and notifications. Signing out stops them.
 */
export function useChatsBackground(signedIn: boolean) {
  const t = useT();
  const words = useRef({ reply: "", placeholder: "", send: "", photo: "" });
  words.current = { reply: t("Reply"), placeholder: t("Message"), send: t("Send"), photo: t("Photo") };

  useEffect(() => {
    if (!signedIn || !appRuntime.simulateIncoming) return;
    return startIncomingMessages(() => words.current);
  }, [signedIn]);
}

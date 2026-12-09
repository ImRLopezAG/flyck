import { createFileRoute, notFound } from "flyck";
import { chat, CONTACT } from "../../../chat/conversation";
import { ConversationScreen } from "../../../chat/ConversationScreen";

// The conversation. `chatbench://chats/maya` opens it. The screen draws its own messenger header,
// and the route pads it by the keyboard's height so the composer rides on top of the keyboard.
export const Route = createFileRoute("/_tabs/chats/$chatId")({
  beforeLoad: ({ params }) => {
    if (params.chatId !== CONTACT.id) throw notFound();
  },
  screen: { title: CONTACT.name, headerShown: false },
  keyboard: { avoid: "inset", dismissOnScroll: "interactive" },
  component: function Conversation() {
    return <ConversationScreen chat={chat()} />;
  },
});

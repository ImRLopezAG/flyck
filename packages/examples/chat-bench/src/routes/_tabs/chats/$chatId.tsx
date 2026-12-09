import { createFileRoute, notFound } from "flyck";
import { chatFor } from "../../../chat/conversation";
import { ConversationScreen } from "../../../chat/ConversationScreen";
import { findChat } from "../../../app/store";
import { person } from "../../../app/directory";

// A conversation. `chatbench://chats/maya` opens the 10,000-message benchmark chat. The screen
// draws its own messenger header, and the route pads it by the keyboard's height so the
// composer rides on top of the keyboard.
export const Route = createFileRoute("/_tabs/chats/$chatId")({
  beforeLoad: ({ params }) => {
    if (findChat(params.chatId) === undefined) throw notFound();
  },
  screen: ({ params }) => ({ title: findChat(params.chatId)?.title ?? "", headerShown: false, tabBarHidden: true }),
  keyboard: { avoid: "inset", dismissOnScroll: "interactive" },
  component: function Conversation() {
    const { chatId } = Route.useParams();
    const summary = findChat(chatId)!;
    const subtitle =
      summary.kind === "group"
        ? summary.members.map((id) => person(id)?.name.split(" ")[0]).join(", ")
        : summary.benchmark === true
          ? "online"
          : "last seen recently";
    return (
      <ConversationScreen
        chat={chatFor(chatId)}
        peer={{ id: chatId, title: summary.title, subtitle, avatar: summary.avatar }}
      />
    );
  },
});

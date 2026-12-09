import { createFileRoute, Link } from "flyck";
import { Image, ScrollView, ScrollViewContent, Text, View } from "nitro-ui-renderer";
import { avatar } from "../../../chat/assets";
import { CONTACT, conversationMessages } from "../../../chat/conversation";
import { clock } from "../../../chat/format";
import { colors } from "../../../chat/theme";

function preview(): { text: string; time: string } {
  const last = conversationMessages().at(-1)!;
  const text = last.type === "photo" ? "📷 Photo" : last.type === "voice" ? "🎤 Voice message" : last.text!;
  return { text, time: clock(Date.parse(last.timestamp) / 1000) };
}

// The chat list: the split view's sidebar. The one conversation opens the benchmark.
export const Route = createFileRoute("/_tabs/chats/")({
  screen: { title: "Chats" },
  component: function Chats() {
    const last = preview();
    return (
      <ScrollView layout={{ flex: 1 }}>
        <ScrollViewContent>
          <Link to="/new-chat" layout={{ paddingHorizontal: 16, paddingVertical: 10 }}>
            <Text fontSize={17} color={colors.accent}>
              New chat
            </Text>
          </Link>
          <Link
            to="/chats/$chatId"
            params={{ chatId: CONTACT.id }}
            layout={{ flexDirection: "row", padding: 12, gap: 12 }}
          >
            <Image image={avatar} layout={{ width: 52, height: 52, overflow: "hidden" }} style={{ cornerRadius: 26 }} />
            <View layout={{ flex: 1, gap: 2 }}>
              <View layout={{ flexDirection: "row", justifyContent: "space-between" }}>
                <Text fontSize={17} fontWeight="semibold">
                  {CONTACT.name}
                </Text>
                <Text fontSize={14} color={colors.secondary}>
                  {last.time}
                </Text>
              </View>
              <Text fontSize={15} color={colors.secondary} numberOfLines={2}>
                {last.text}
              </Text>
            </View>
          </Link>
        </ScrollViewContent>
      </ScrollView>
    );
  },
});

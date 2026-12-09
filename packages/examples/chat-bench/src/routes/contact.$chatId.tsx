import { createFileRoute, notFound } from "flyck";
import { Image, Text, View } from "nitro-ui-renderer";
import { avatar } from "../chat/assets";
import { CONTACT } from "../chat/conversation";
import { colors } from "../chat/theme";

// Contact info, opened from the conversation's header as a sheet.
export const Route = createFileRoute("/contact/$chatId")({
  beforeLoad: ({ params }) => {
    if (params.chatId !== CONTACT.id) throw notFound();
  },
  presentation: "sheet",
  sheet: { detents: [0.5, 1], grabber: true },
  screen: { title: "Contact info" },
  component: function ContactInfo() {
    return (
      <View layout={{ flex: 1, alignItems: "center", paddingTop: 32, gap: 8 }} style={{ background: 0xf2f2f7ff }}>
        <Image image={avatar} layout={{ width: 96, height: 96, overflow: "hidden" }} style={{ cornerRadius: 48 }} />
        <Text fontSize={24} fontWeight="semibold">
          {CONTACT.name}
        </Text>
        <Text fontSize={15} color={colors.secondary}>
          {CONTACT.status}
        </Text>
      </View>
    );
  },
});

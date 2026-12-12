import { useT } from "@flyck/i18n";
import { createFileRoute, useRouter } from "flyck";
import { Form, ListItem, Section } from "@flyck/ui";
import { ScrollView, ScrollViewContent } from "nitro-ui-renderer";
import { updateChat, useChats } from "../../../../lib/store";
import { Avatar } from "../../../../components/ui";

// Archived chats: native grouped rows; Unarchive is a swipe or the trailing button.
export const Route = createFileRoute("/_tabs/chats/_lists/archived")({
  screen: ({ t }) => ({ title: t("Archived") }),
  component: function Archived() {
    const router = useRouter();
    const t = useT();
    const archived = useChats().filter((chat) => chat.archived);
    return (
      <ScrollView>
        <ScrollViewContent>
          <Form>
            <Section footer={t("Archived chats stay archived when a new message arrives.")}>
              {archived.map((chat) => (
                <ListItem
                  key={chat.id}
                  title={chat.title}
                  subtitle={chat.last.text}
                  leading={<Avatar image={chat.avatar} size={40} />}
                  disclosure
                  onPress={() => void router.navigate({ to: "/chats/$chatId", params: { chatId: chat.id } })}
                  trailing={undefined}
                />
              ))}
              {archived.length === 0 ? <ListItem title={t("No archived chats")} dimmed /> : null}
            </Section>
            {archived.length > 0 ? (
              <Section>
                <ListItem
                  title={t("Unarchive all")}
                  onPress={() => archived.forEach((chat) => updateChat(chat.id, { archived: false }))}
                />
              </Section>
            ) : null}
          </Form>
        </ScrollViewContent>
      </ScrollView>
    );
  },
});

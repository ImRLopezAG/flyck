import { useT } from "@flyck/i18n";
import { createFileRoute, useRouter } from "flyck";
import { Form, ListItem, Section } from "@flyck/ui";
import { ScrollView, ScrollViewContent } from "nitro-ui-renderer";
import { CHATS, PEOPLE } from "../lib/directory";
import { Avatar } from "../components/ui";
import { signedIn } from "./modules/helpers/guard";

// Starting a chat: a modal over the tabs listing the contacts.
export const Route = createFileRoute("/new-chat")({
  middleware: [signedIn],
  presentation: "modal",
  screen: ({ t }) => ({
    title: t("New chat"),
    headerLeftItems: [
      { title: t("Cancel"), ios: { systemItem: "cancel" }, android: { icon: "ic_close" }, to: "/chats" },
    ],
  }),
  component: function NewChat() {
    const router = useRouter();
    const t = useT();
    return (
      <ScrollView>
        <ScrollViewContent>
          <Form>
            <Section>
              <ListItem title={t("New group")} icon={{ ios: "person.2" }} />
              <ListItem title={t("New contact")} icon={{ ios: "person.badge.plus" }} />
              <ListItem title={t("New community")} icon={{ ios: "person.3" }} />
            </Section>
            <Section header={t("Contacts")}>
              {PEOPLE.map((entry) => {
                const chat = CHATS.find((candidate) => candidate.kind === "direct" && candidate.id === entry.id);
                return (
                  <ListItem
                    key={entry.id}
                    title={entry.name}
                    subtitle={entry.about}
                    subtitleLines={1}
                    leading={<Avatar image={entry.avatar} size={40} />}
                    {...(chat === undefined
                      ? { dimmed: true }
                      : { onPress: () => router.history.replace(`/chats/${chat.id}`) })}
                  />
                );
              })}
            </Section>
          </Form>
        </ScrollViewContent>
      </ScrollView>
    );
  },
});

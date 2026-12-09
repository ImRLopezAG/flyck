import { createFileRoute, useRouter } from "flyck";
import { Form, ListItem, Section } from "@flyck/ui";
import { ScrollView, ScrollViewContent } from "nitro-ui-renderer";
import { CHATS, PEOPLE } from "../app/directory";
import { Avatar } from "../app/ui";
import { signedIn } from "../app/guard";

// Starting a chat: a modal over the tabs listing the contacts.
export const Route = createFileRoute("/new-chat")({
  middleware: [signedIn],
  presentation: "modal",
  screen: {
    title: "New chat",
    headerLeftItems: [{ title: "Cancel", ios: { systemItem: "cancel" }, android: { icon: "ic_close" }, to: "/chats" }],
  },
  component: function NewChat() {
    const router = useRouter();
    return (
      <ScrollView>
        <ScrollViewContent>
          <Form>
            <Section>
              <ListItem title="New group" icon={{ ios: "person.2" }} />
              <ListItem title="New contact" icon={{ ios: "person.badge.plus" }} />
              <ListItem title="New community" icon={{ ios: "person.3" }} />
            </Section>
            <Section header="Contacts">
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

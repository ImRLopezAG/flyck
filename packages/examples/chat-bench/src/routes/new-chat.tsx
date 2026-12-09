import { createFileRoute, useRouter } from "flyck";
import { Form, ListItem, Section } from "@flyck/ui";
import { ScrollView, ScrollViewContent } from "nitro-ui-renderer";
import { CONTACT } from "../chat/conversation";

// Starting a chat: a modal over the tabs listing the contacts.
export const Route = createFileRoute("/new-chat")({
  presentation: "modal",
  screen: {
    title: "New chat",
    headerLeftItems: [{ title: "Cancel", ios: { systemItem: "cancel" }, to: "/chats" }],
  },
  component: function NewChat() {
    const router = useRouter();
    return (
      <ScrollView>
        <ScrollViewContent>
          <Form>
            <Section header="Contacts">
              <ListItem
                title={CONTACT.name}
                subtitle={CONTACT.status}
                onPress={() => {
                  router.history.replace(`/chats/${CONTACT.id}`);
                }}
              />
            </Section>
          </Form>
        </ScrollViewContent>
      </ScrollView>
    );
  },
});

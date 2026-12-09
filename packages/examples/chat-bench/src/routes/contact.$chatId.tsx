import { createFileRoute, notFound, useRouter } from "flyck";
import { Form, ListItem, Section } from "@flyck/ui";
import { ScrollView, ScrollViewContent, View } from "nitro-ui-renderer";
import { person } from "../app/directory";
import { findChat, updateChat } from "../app/store";
import { Avatar, Secondary, Title } from "../app/ui";
import { signedIn } from "../app/guard";

// Chat info, opened from the conversation's header as a sheet.
export const Route = createFileRoute("/contact/$chatId")({
  middleware: [signedIn],
  beforeLoad: ({ params }) => {
    if (findChat(params.chatId) === undefined) throw notFound();
  },
  presentation: "sheet",
  sheet: { detents: [0.5, 1], grabber: true },
  screen: { title: "Contact info" },
  component: function ContactInfo() {
    const router = useRouter();
    const chat = findChat(Route.useParams().chatId)!;
    const entry = chat.kind === "direct" ? person(chat.id) : undefined;
    return (
      <ScrollView>
        <ScrollViewContent>
          <View layout={{ alignItems: "center", paddingTop: 24, gap: 6 }}>
            <Avatar image={chat.avatar} size={96} />
            <Title size={24}>{chat.title}</Title>
            <Secondary>{entry?.phone ?? `Group · ${chat.members.length + 1} members`}</Secondary>
          </View>
          <Form>
            {entry === undefined ? null : (
              <Section>
                <ListItem title={entry.about} subtitle="About" />
              </Section>
            )}
            <Section>
              <ListItem
                title={chat.favorite ? "Remove from Favorites" : "Add to Favorites"}
                icon={{ ios: "heart" }}
                onPress={() => updateChat(chat.id, { favorite: !chat.favorite })}
              />
              <ListItem
                title="Archive chat"
                icon={{ ios: "archivebox" }}
                onPress={() => {
                  updateChat(chat.id, { archived: true });
                  void router.navigate({ to: "/chats" });
                }}
              />
            </Section>
          </Form>
        </ScrollViewContent>
      </ScrollView>
    );
  },
});

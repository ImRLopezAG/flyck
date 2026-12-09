import { createFileRoute, notFound, useRouter } from "flyck";
import { Form, ListItem, Section } from "@flyck/ui";
import { ScrollView, ScrollViewContent } from "nitro-ui-renderer";
import { findChat } from "../app/store";
import { signedIn } from "../app/guard";

/** What the composer's plus button can attach. */
export const ATTACHMENTS = [
  { id: "camera", title: "Camera" },
  { id: "photo", title: "Photo & video library" },
  { id: "document", title: "Document" },
  { id: "location", title: "Location" },
] as const;

// The attach sheet, opened by the composer's plus button. It rests at half height.
export const Route = createFileRoute("/attach/$chatId")({
  middleware: [signedIn],
  beforeLoad: ({ params }) => {
    if (findChat(params.chatId) === undefined) throw notFound();
  },
  presentation: "sheet",
  sheet: { detents: ["medium", "large"], grabber: true },
  screen: { title: "Attach" },
  component: function Attach() {
    const router = useRouter();
    return (
      <ScrollView>
        <ScrollViewContent>
          <Form>
            <Section>
              {ATTACHMENTS.map((item) => (
                <ListItem key={item.id} title={item.title} onPress={() => router.history.back()} />
              ))}
            </Section>
          </Form>
        </ScrollViewContent>
      </ScrollView>
    );
  },
});

import { useT } from "@flyck/i18n";
import { createFileRoute, notFound, useRouter } from "flyck";
import { Form, ListItem, Section } from "@flyck/ui";
import { ScrollView, ScrollViewContent } from "nitro-ui-renderer";
import { findChat } from "../app/store";
import { signedIn } from "../app/guard";

/** What the composer's plus button can attach. */
export const ATTACHMENTS = ["camera", "photo", "document", "location"] as const;

// The attach sheet, opened by the composer's plus button. It rests at half height.
export const Route = createFileRoute("/attach/$chatId")({
  middleware: [signedIn],
  beforeLoad: ({ params }) => {
    if (findChat(params.chatId) === undefined) throw notFound();
  },
  presentation: "sheet",
  sheet: { detents: ["medium", "large"], grabber: true },
  screen: ({ t }) => ({ title: t("Attach") }),
  component: function Attach() {
    const router = useRouter();
    const t = useT();
    const titles = {
      camera: t("Camera"),
      photo: t("Photo & video library"),
      document: t("Document"),
      location: t("Location"),
    };
    return (
      <ScrollView>
        <ScrollViewContent>
          <Form>
            <Section>
              {ATTACHMENTS.map((id) => (
                <ListItem key={id} title={titles[id]} onPress={() => router.history.back()} />
              ))}
            </Section>
          </Form>
        </ScrollViewContent>
      </ScrollView>
    );
  },
});

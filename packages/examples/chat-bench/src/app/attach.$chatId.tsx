import { useT } from "@flyck/i18n";
import { createFileRoute, notFound, useRouter } from "flyck";
import { Form, ListItem, Section } from "@flyck/ui";
import { ScrollView, ScrollViewContent } from "nitro-ui-renderer";
import { findChat } from "../lib/store";
import { signedIn } from "./modules/helpers/guard";
import { useOpenCamera } from "./modules/hooks/open-camera";
import { usePickMedia } from "./attach.$chatId/modules/hooks/pick-media";

/** What the composer's plus button can attach. */
export const ATTACHMENTS = ["camera", "photo", "document", "location"] as const;

const ICONS = {
  camera: { ios: "camera" },
  photo: { ios: "photo.on.rectangle" },
  document: { ios: "doc" },
  location: { ios: "location" },
} as const;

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
    const { chatId } = Route.useParams();
    const pick = usePickMedia(chatId);
    // The camera takes the sheet's place, so closing it returns to the conversation.
    const openCamera = useOpenCamera(chatId, { replace: true });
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
                <ListItem
                  key={id}
                  title={titles[id]}
                  icon={ICONS[id]}
                  {...(id === "camera"
                    ? { onPress: openCamera }
                    : id === "photo"
                      ? { onPress: () => void pick().then(() => router.history.back()) }
                      : { dimmed: true, subtitle: t("Not available in this demo") })}
                />
              ))}
            </Section>
          </Form>
        </ScrollViewContent>
      </ScrollView>
    );
  },
});

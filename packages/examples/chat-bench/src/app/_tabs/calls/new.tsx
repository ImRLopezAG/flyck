import { useT } from "@flyck/i18n";
import { createFileRoute, useRouter } from "flyck";
import { Alert, Form, IconButton, ListItem, Section } from "@flyck/ui";
import { Platform } from "nitro-ui-core";
import { ScrollView, ScrollViewContent } from "nitro-ui-renderer";
import { PEOPLE } from "../../../lib/directory";
import { Avatar } from "../../../components/ui";

// Calls › Call: the contacts, each with a voice and a video call. The app places no real calls:
// picking one shows the call's native alert.
export const Route = createFileRoute("/_tabs/calls/new")({
  screen: ({ t }) => ({ title: t("New call") }),
  component: function NewCall() {
    const t = useT();
    const router = useRouter();
    const call = (name: string, video: boolean) =>
      void Alert.show({
        title: video ? t("Video call with {name}", { name }) : t("Calling {name}…", { name }),
        message: t("This demo places no real calls."),
        actions: [{ title: t("End call"), role: "destructive", onPress: () => router.history.back() }],
      });
    return (
      <ScrollView>
        <ScrollViewContent>
          <Form>
            <Section header={t("Contacts")}>
              {PEOPLE.map((entry) => (
                <ListItem
                  key={entry.id}
                  title={entry.name}
                  subtitle={entry.phone}
                  leading={<Avatar image={entry.avatar} size={40} />}
                  onPress={() => call(entry.name, false)}
                  trailing={
                    <IconButton
                      icon={Platform.OS === "ios" ? "video" : "ic_videocam"}
                      title={t("Video call")}
                      onPress={() => call(entry.name, true)}
                    />
                  }
                />
              ))}
            </Section>
          </Form>
        </ScrollViewContent>
      </ScrollView>
    );
  },
});

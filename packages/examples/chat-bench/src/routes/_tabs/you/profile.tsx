import { useT } from "@flyck/i18n";
import { createFileRoute, useRouter } from "flyck";
import { Button, Form, ListItem, Section, toast } from "@flyck/ui";
import { ScrollView, ScrollViewContent, View } from "nitro-ui-renderer";
import { saveProfile, useProfile } from "../../../app/profile";
import { imagePicker } from "flyck/device";
import { MyAvatar } from "../../../app/ui";

// The profile, pushed from You: a large avatar with Edit photo, then each field as a native row
// that opens its editor.
export const Route = createFileRoute("/_tabs/you/profile")({
  screen: ({ t }) => ({ title: t("Profile") }),
  component: function Profile() {
    const profile = useProfile();
    const router = useRouter();
    const t = useT();
    const edit = (field: string) => void router.navigate({ to: "/you/edit/$field", params: { field } });
    return (
      <ScrollView>
        <ScrollViewContent>
          <View layout={{ alignItems: "center", gap: 8, paddingVertical: 20 }}>
            <MyAvatar size={120} />
            <Button
              title={t("Edit photo")}
              ios={{ variant: "plain" }}
              android={{ variant: "text" }}
              onPress={() =>
                void imagePicker.pick({ media: "images", limit: 1, quality: 0.9 }).then(
                  ([picked]) => {
                    if (picked !== undefined) saveProfile({ photo: picked.uri });
                  },
                  () => toast.error({ title: t("Could not open your photos") }),
                )
              }
            />
          </View>
          <Form>
            <Section>
              <ListItem title={t("Name")} trailing={profile.name} disclosure onPress={() => edit("name")} />
              <ListItem title={t("About")} trailing={profile.about} disclosure onPress={() => edit("about")} />
              <ListItem
                title={t("Username")}
                trailing={`@${profile.username}`}
                disclosure
                onPress={() => edit("username")}
              />
            </Section>
            <Section>
              <ListItem title={t("Phone number")} trailing={profile.phone} />
              <ListItem
                title={t("Links")}
                trailing={profile.link === "" ? t("Add") : profile.link}
                disclosure
                onPress={() => edit("link")}
              />
            </Section>
          </Form>
        </ScrollViewContent>
      </ScrollView>
    );
  },
});

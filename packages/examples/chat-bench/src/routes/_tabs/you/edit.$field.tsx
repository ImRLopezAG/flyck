import { useT } from "@flyck/i18n";
import { createFileRoute, notFound, useRouter } from "flyck";
import { Form, Section, TextField } from "@flyck/ui";
import { useState } from "react";
import { ScrollView, ScrollViewContent } from "nitro-ui-renderer";
import { PROFILE_FIELDS, saveProfile, useProfile, type ProfileField } from "../../../app/profile";

// Edits one profile field; Save in the bar writes it.
export const Route = createFileRoute("/_tabs/you/edit/$field")({
  beforeLoad: ({ params }) => {
    if (!PROFILE_FIELDS.includes(params.field as ProfileField)) throw notFound();
  },
  screen: ({ params, t }) => {
    const titles: Record<ProfileField, string> = {
      name: t("Name"),
      about: t("About"),
      username: t("Username"),
      link: t("Links"),
    };
    return { title: titles[params.field as ProfileField] ?? "" };
  },
  component: function EditField() {
    const field = Route.useParams().field as ProfileField;
    const profile = useProfile();
    const router = useRouter();
    const t = useT();
    const [value, setValue] = useState(profile[field]);
    const spec: Record<ProfileField, { title: string; help: string }> = {
      name: { title: t("Name"), help: t("People see this name in chats and calls.") },
      about: { title: t("About"), help: t("A line about you, under your name.") },
      username: { title: t("Username"), help: t("Others can find you by your username.") },
      link: { title: t("Links"), help: t("A link shown on your profile.") },
    };
    return (
      <ScrollView>
        <ScrollViewContent>
          <Form>
            <Section footer={spec[field].help}>
              <TextField
                value={value}
                label={spec[field].title}
                autoCapitalize={field === "username" || field === "link" ? "none" : "sentences"}
                returnKeyType="done"
                onChangeText={setValue}
                onSubmit={() => {
                  saveProfile({ [field]: value.trim() });
                  router.history.back();
                }}
              />
            </Section>
          </Form>
        </ScrollViewContent>
      </ScrollView>
    );
  },
});

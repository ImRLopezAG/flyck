import { createFileRoute, notFound, useRouter } from "flyck";
import { Form, Section, TextField } from "@flyck/ui";
import { useState } from "react";
import { ScrollView, ScrollViewContent } from "nitro-ui-renderer";
import { PROFILE_FIELDS, saveProfile, useProfile, type ProfileField } from "../../../app/profile";

// Edits one profile field; Save in the bar writes it.
export const Route = createFileRoute("/_tabs/you/edit/$field")({
  beforeLoad: ({ params }) => {
    if (!(params.field in PROFILE_FIELDS)) throw notFound();
  },
  screen: ({ params }) => ({ title: PROFILE_FIELDS[params.field as ProfileField]?.title ?? "" }),
  component: function EditField() {
    const field = Route.useParams().field as ProfileField;
    const profile = useProfile();
    const router = useRouter();
    const [value, setValue] = useState(profile[field]);
    const spec = PROFILE_FIELDS[field];
    return (
      <ScrollView>
        <ScrollViewContent>
          <Form>
            <Section footer={spec.help}>
              <TextField
                value={value}
                label={spec.title}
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

import { createFileRoute, useRouter } from "nitro-router";
import { useRouteForm } from "nitro-router/form";
import { useT } from "nitro-router/i18n";
import { Button, Section, TextField } from "nitro-router/ui";
import { Text } from "../components/Text";
import { Page } from "../components/Page";
import { notify, readPreferences, savePreferences } from "../preferences";

// A form that asks before leaving with unsaved edits and saves into the preferences collection.
export const Route = createFileRoute("/profile")({
  screen: ({ t }) => ({ title: t("Profile") }),
  keyboard: { avoid: "inset", dismissOnScroll: "interactive" },
  component: function Profile() {
    const t = useT();
    const router = useRouter();
    const form = useRouteForm({
      defaultValues: { name: readPreferences().name, email: readPreferences().email },
      preventLeave: true,
      onSubmit: async ({ value }) => {
        await savePreferences(value);
        notify(t("Profile saved"));
        router.history.back();
      },
    });
    return (
      <Page>
        <Section header={t("Profile")}>
          <form.Field name="name">
            {(field) => (
              <TextField
                value={field.state.value}
                onChangeText={field.handleChange}
                placeholder={t("Name")}
                returnKeyType="next"
              />
            )}
          </form.Field>
          <form.Field name="email">
            {(field) => (
              <TextField
                value={field.state.value}
                onChangeText={field.handleChange}
                placeholder={t("Email")}
                keyboardType="email"
                returnKeyType="done"
                onSubmit={() => void form.handleSubmit()}
              />
            )}
          </form.Field>
        </Section>
        <form.Subscribe selector={(state) => state.isDirty}>
          {(dirty) => <Text>{dirty ? t("Unsaved changes") : t("No changes")}</Text>}
        </form.Subscribe>
        <Button title={t("Save")} onPress={() => void form.handleSubmit()} />
      </Page>
    );
  },
});

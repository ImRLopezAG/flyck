import { createFileRoute, useRouter } from "nitro-router";
import { useRouteForm } from "nitro-router/form";
import { useT } from "nitro-router/i18n";
import { Button, Section, TextField } from "nitro-router/ui";
import { Page } from "../components/Page";
import { notify, readPreferences, savePreferences } from "../preferences";
import { Text } from "nitro-ui-renderer";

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
                label={t("Name")}
                autoComplete="name"
                autoCapitalize="words"
                returnKeyType="next"
              />
            )}
          </form.Field>
          <form.Field name="email">
            {(field) => (
              <TextField
                value={field.state.value}
                onChangeText={field.handleChange}
                label={t("Email")}
                autoComplete="email"
                autoCapitalize="none"
                autoCorrect={false}
                clearButton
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
        <Button
          title={t("Save")}
          ios={{ variant: "prominent" }}
          android={{ variant: "filled" }}
          onPress={() => void form.handleSubmit()}
        />
      </Page>
    );
  },
});

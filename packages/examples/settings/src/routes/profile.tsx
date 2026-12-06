import { createFileRoute, useRouter } from "nitro-router";
import { useRouteForm } from "nitro-router/form";
import { useT } from "nitro-router/i18n";
import { imagePicker } from "nitro-router/device";
import { Button, ListItem, Section, TextField } from "nitro-router/ui";
import { Page } from "../components/Page";
import { notify, readPreferences, savePreferences } from "../preferences";
import { Text } from "nitro-ui-renderer";
import { Avatar } from "../components/Avatar";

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
    const avatar = readPreferences().avatar;
    const choosePhoto = async () => {
      try {
        // The system photo picker needs no permission; cancelling returns no photos.
        const [photo] = await imagePicker.pick({ limit: 1, quality: 0.8 });
        // The picked file is temporary: the system can clear it, so a real app copies it into its
        // own storage. nitro-router has no file API for that yet, so the example keeps the path.
        if (photo !== undefined) await savePreferences({ avatar: photo.uri });
      } catch (error) {
        notify(error instanceof Error ? error.message : String(error));
      }
    };
    return (
      <Page>
        <Section header={t("Photo")}>
          <ListItem
            title={t("Choose photo")}
            icon={{ ios: "photo", android: "image" }}
            trailing={<Avatar uri={avatar} />}
            onPress={() => void choosePhoto()}
          />
        </Section>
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

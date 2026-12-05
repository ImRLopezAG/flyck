import { useRouter } from "nitro-router";
import { useRouteForm } from "nitro-router/form";
import { Button, ScrollView, TextField, VStack } from "nitro-router/ui";
import { ScrollViewContent, Text } from "nitro-ui-renderer";

/** Saved profile values, kept across screens so the lab shows what a submit wrote. */
export const savedProfile = { name: "Ada", email: "ada@example.com", phone: "" };

// Three chained fields: return on name and email moves to the next field, return on phone saves.
// Edits ask before the screen closes; Save writes them and goes back without asking.
export function ProfileForm() {
  const router = useRouter();
  const form = useRouteForm({
    defaultValues: { ...savedProfile },
    preventLeave: true,
    onSubmit: ({ value }) => {
      Object.assign(savedProfile, value);
      router.history.back();
    },
  });
  return (
    <ScrollView>
      <ScrollViewContent>
        <VStack spacing={12} layout={{ padding: 16 }}>
          <form.Field name="name">
            {(field) => (
              <TextField
                value={field.state.value}
                onChangeText={field.handleChange}
                placeholder="Name"
                returnKeyType="next"
              />
            )}
          </form.Field>
          <form.Field name="email">
            {(field) => (
              <TextField
                value={field.state.value}
                onChangeText={field.handleChange}
                placeholder="Email"
                keyboardType="email"
                returnKeyType="next"
              />
            )}
          </form.Field>
          <form.Field name="phone">
            {(field) => (
              <TextField
                value={field.state.value}
                onChangeText={field.handleChange}
                placeholder="Phone"
                keyboardType="phone"
                returnKeyType="done"
                onSubmit={() => void form.handleSubmit()}
              />
            )}
          </form.Field>
          <form.Subscribe selector={(state) => state.isDirty}>
            {(dirty) => <Text>{dirty ? "Unsaved changes" : "No changes"}</Text>}
          </form.Subscribe>
          <Button title="Save" onPress={() => void form.handleSubmit()} />
        </VStack>
      </ScrollViewContent>
    </ScrollView>
  );
}

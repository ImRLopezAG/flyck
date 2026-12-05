import { createFileRoute } from "nitro-router";
import { Button } from "nitro-router/ui";
import { View } from "nitro-ui-renderer";
import { ProfileForm } from "../forms/ProfileForm";

// Route forms and keyboard: the form below asks before a back swipe, the back button or Android
// Back discards edits, keeps its fields above the keyboard, and hides the keyboard on drag.
export const Route = createFileRoute("/forms-lab")({
  screen: { title: "Forms lab" },
  keyboard: { avoid: "inset", dismissOnScroll: "interactive" },
  component: () => (
    <View layout={{ flex: 1 }}>
      <Button title="Edit in a sheet" to="/forms-sheet" layout={{ margin: 16 }} />
      <ProfileForm />
    </View>
  ),
});

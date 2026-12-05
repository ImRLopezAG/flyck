import { createFileRoute } from "nitro-router";
import { Button } from "nitro-router/ui";
import { useSafeAreaInsets, View } from "nitro-ui-renderer";
import { ProfileForm } from "../forms/ProfileForm";

// Route forms and keyboard: the form below asks before a back swipe, the back button or Android
// Back discards edits, keeps its fields above the keyboard, and hides the keyboard on drag.
export const Route = createFileRoute("/forms-lab")({
  screen: { title: "Forms lab" },
  keyboard: { avoid: "inset", dismissOnScroll: "interactive" },
  component: function FormsLab() {
    // Content starts below the native navigation bar, which overlaps it otherwise.
    const insets = useSafeAreaInsets();
    return (
      <View layout={{ flex: 1, paddingTop: insets.top }}>
        <Button title="Edit in a sheet" to="/forms-sheet" layout={{ margin: 16 }} />
        <ProfileForm />
      </View>
    );
  },
});

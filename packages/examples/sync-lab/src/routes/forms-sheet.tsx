import { createFileRoute } from "nitro-router";
import { ProfileForm } from "../forms/ProfileForm";

// The same form in a sheet: a swipe-down with edits asks first, and the keyboard inset keeps the
// focused field visible at both detents.
export const Route = createFileRoute("/forms-sheet")({
  presentation: "sheet",
  sheet: { detents: ["medium", "large"] },
  screen: { title: "Edit profile" },
  keyboard: { avoid: "inset", dismissOnScroll: true },
  component: ProfileForm,
});

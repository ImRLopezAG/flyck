import { createFileRoute, redirect } from "nitro-router";
import { Text } from "../components/Text";
import { Screen } from "../components/Screen";
import { session } from "../auth";

// "Log in to continue": logged out, login is presented over the current screen.
export const Route = createFileRoute("/compose")({
  screen: { title: "Compose" },
  beforeLoad: () => {
    if (session.user === null) throw redirect({ to: "/login", presentation: "modal" });
  },
  component: () => (
    <Screen>
      <Text>Compose (signed in)</Text>
    </Screen>
  ),
});

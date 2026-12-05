import { createFileRoute, useNavigate } from "nitro-router";
import { Text } from "../components/Text";
import { Button } from "../components/Button";
import { Screen } from "../components/Screen";
import { session } from "../auth";

export const Route = createFileRoute("/login")({
  screen: { title: "Log in" },
  component: function Login() {
    const navigate = useNavigate();
    return (
      <Screen>
        <Text>Logged out</Text>
        <Button
          label="Log in as ada"
          onPress={() => {
            session.user = { id: "ada" };
            void navigate({ to: "/account", replace: true });
          }}
        />
      </Screen>
    );
  },
});

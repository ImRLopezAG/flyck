import { createFileRoute, useRouter } from "nitro-router";
import { Button, TextField, VStack } from "nitro-router/ui";
import { useState } from "react";
import { Screen } from "../components/Screen";
import { session } from "../auth";
import { Text } from "nitro-ui-renderer";

export const Route = createFileRoute("/login")({
  validateSearch: (search: Record<string, unknown>) => ({
    from: typeof search.from === "string" ? search.from : undefined,
  }),
  screen: { title: "Sign in" },
  component: function Login() {
    const router = useRouter();
    const { from } = Route.useSearch();
    const [name, setName] = useState("Ada");
    const [password, setPassword] = useState("");
    const [error, setError] = useState<string | undefined>();
    return (
      <Screen>
        <VStack spacing={12}>
          <Text fontSize={22}>Welcome to Kitchen Sink</Text>
          <Text>Sign in to see your notes. Any name works.</Text>
          <TextField
            value={name}
            label="Username"
            placeholder="Your name"
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="next"
            onChangeText={setName}
          />
          <TextField
            value={password}
            label="Password"
            secure
            autoComplete="password"
            returnKeyType="go"
            error={error}
            helper="Any password of four characters or more."
            onChangeText={(text) => {
              setPassword(text);
              setError(undefined);
            }}
          />
          <Button
            title="Sign in"
            ios={{ variant: "prominent", size: "large" }}
            android={{ variant: "filled" }}
            disabled={name.trim() === ""}
            layout={{ alignSelf: "stretch" }}
            onPress={() => {
              if (password.length < 4) {
                setError("The password needs four characters or more.");
                return;
              }
              session.user = { name: name.trim() };
              // Replace the login screen, so back can't return to it.
              router.history.replace(from ?? "/notes");
            }}
          />
        </VStack>
      </Screen>
    );
  },
});

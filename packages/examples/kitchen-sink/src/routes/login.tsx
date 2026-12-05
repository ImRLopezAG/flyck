import { createFileRoute, useRouter } from "nitro-router";
import { Button, TextField, VStack } from "nitro-router/ui";
import { Text } from "../components/Text";
import { useState } from "react";
import { Screen } from "../components/Screen";
import { session } from "../auth";

export const Route = createFileRoute("/login")({
  validateSearch: (search: Record<string, unknown>) => ({
    from: typeof search.from === "string" ? search.from : undefined,
  }),
  screen: { title: "Sign in" },
  component: function Login() {
    const router = useRouter();
    const { from } = Route.useSearch();
    const [name, setName] = useState("Ada");
    return (
      <Screen>
        <VStack spacing={12}>
          <Text fontSize={22}>Welcome to Kitchen Sink</Text>
          <Text>Sign in to see your notes. Any name works.</Text>
          <TextField value={name} placeholder="Your name" onChangeText={setName} />
          <Button
            title="Sign in"
            ios={{ variant: "prominent" }}
            disabled={name.trim() === ""}
            onPress={() => {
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

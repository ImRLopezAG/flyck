import { useState } from "react";
import { createFileRoute } from "nitro-router";
import { useExperiment, useFlag } from "nitro-router/flags";
import { Text } from "../components/Text";
import { Button } from "../components/Button";
import { Screen } from "../components/Screen";
import { labAuth } from "../labAuth";

// Device checks for feature flags. `myapp://flags-lab` opens it. Signed out, the declared defaults
// show; user a and user b each get their own values from the lab's provider.
export const Route = createFileRoute("/flags-lab")({
  screen: { title: "Flags lab" },
  component: function FlagsLab() {
    const editor = useFlag("new-editor");
    const button = useExperiment("checkout-button");
    const [user, setUser] = useState(() => labAuth.state().user?.id ?? "nobody");
    const signIn = async (id: string) => {
      await labAuth.signOut();
      await labAuth.signIn({ id });
      setUser(id);
    };
    return (
      <Screen>
        <Text>{`user: ${user}`}</Text>
        <Text>{`new-editor: ${editor}`}</Text>
        <Text>{`checkout-button: ${button ?? "unassigned"}`}</Text>
        <Button label="Sign in as user a" onPress={() => void signIn("a")} />
        <Button label="Sign in as user b" onPress={() => void signIn("b")} />
        <Button label="Sign out" onPress={() => void labAuth.signOut().then(() => setUser("nobody"))} />
      </Screen>
    );
  },
});

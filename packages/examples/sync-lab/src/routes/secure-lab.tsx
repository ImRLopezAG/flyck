import { createFileRoute, useScreenCapture } from "nitro-router";
import { Button, VStack } from "nitro-router/ui";
import { Text } from "../components/Text";
import { useState } from "react";
import { Screen } from "../components/Screen";

// A normal screen that reports captures, and the links to a screen that blocks them: screenshots
// and recordings of it come out blank, and the app switcher shows it hidden.
export const Route = createFileRoute("/secure-lab")({
  screen: { title: "Secure screens" },
  component: function SecureLab() {
    const [log, setLog] = useState<string[]>([]);
    const { recording } = useScreenCapture((event) => {
      setLog((previous) => [...previous, event.kind === "screenshot" ? "screenshot" : `recording ${event.active}`]);
    });
    return (
      <Screen>
        <VStack spacing={8}>
          <Text>{`recording: ${String(recording)}`}</Text>
          <Text>{`captures: ${log.length === 0 ? "none" : log.join(", ")}`}</Text>
          <Button title="Open the vault" to="/secure-vault" />
          <Button title="Open the switcher-only screen" to="/secure-switcher" />
        </VStack>
      </Screen>
    );
  },
});

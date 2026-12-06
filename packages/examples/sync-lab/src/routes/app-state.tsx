import { useState } from "react";
import { createFileRoute } from "nitro-router";
import { useAppState, useAppStateEffect } from "nitro-router/state";
import { Text } from "../components/Text";
import { Screen } from "../components/Screen";

/** The window's app state and the transitions seen since launch, for lifecycle checks on device. */
function AppStateLog() {
  const [history, setHistory] = useState<string[]>([]);
  useAppStateEffect((state) => setHistory((current) => [...current, state]));
  return <Text>{`app state ${useAppState()}: ${history.join(" > ")}`}</Text>;
}

// The app-state log as its own lab screen, so no root-level UI covers or shrinks other screens.
export const Route = createFileRoute("/app-state")({
  screen: { title: "App state" },
  component: () => (
    <Screen>
      <AppStateLog />
    </Screen>
  ),
});

import { useEffect, useState } from "react";
import { createFileRoute } from "nitro-router";
import { createSync, useSyncStatus } from "nitro-router/db";
import { Text } from "../components/Text";
import { Screen } from "../components/Screen";
import { Button } from "../components/Button";

export const Route = createFileRoute("/optional-sync-lab")({
  screen: { title: "Optional sync" },
  component: OptionalSyncLab,
});

function OptionalSyncLab() {
  const [message, setMessage] = useState("Local mock; no server requests");
  const [sync, setSync] = useState<ReturnType<typeof createSync>>();
  const status = useSyncStatus();
  useEffect(() => {
    const controller = createSync({
      db: { path: "optional-sync-lab", push: async () => {}, pull: async () => false },
      push: { debounce: 500 },
    });
    setSync(controller);
    return () => controller.dispose();
  }, []);
  return (
    <Screen>
      <Text>{message}</Text>
      <Text>{`pending: ${status.pending}, failed: ${status.failed}`}</Text>
      <Text>{status.lastSyncedAt === undefined ? "Never synced" : "Sync acknowledged"}</Text>
      <Button
        label="Make three quick edits"
        onPress={() => {
          sync?.changed();
          sync?.changed();
          sync?.changed();
        }}
      />
      <Button
        label="Push then pull"
        onPress={() => {
          void sync
            ?.sync()
            .then(() => setMessage("Push and pull complete"))
            .catch((error: unknown) => setMessage(String(error)));
        }}
      />
    </Screen>
  );
}

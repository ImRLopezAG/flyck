import { createFileRoute } from "nitro-router";
import { useSyncStatus } from "nitro-router/db";
import { Button, ListItem, Section, Switch, TextField } from "nitro-router/ui";
import { Page } from "../components";
import { lastSynced } from "../logic";
import { saveSettings, useSettings } from "../settings";
import { applySyncSetting, syncNow, useSyncBusy } from "../sync";

// Sync is off until it is switched on here: the app is local-first, and these numbers matter only
// to someone who turned sync on.
export const Route = createFileRoute("/settings")({
  screen: ({ theme }) => ({ title: "Settings", contentBackgroundColor: theme?.colors.card }),
  keyboard: { avoid: "inset", dismissOnScroll: "interactive" },
  component: function Settings() {
    const settings = useSettings();
    const status = useSyncStatus();
    const busy = useSyncBusy() || status.pushing || status.pulling;
    const setEnabled = (next: boolean) =>
      void saveSettings({ syncEnabled: next })
        .then(applySyncSetting)
        .then(() => (next ? syncNow() : undefined))
        .catch(() => {});
    return (
      <Page>
        <Section
          header="Sync"
          footer="Notes always live on this device. Turn sync on to keep a copy on the server below, and to receive edits made on another install."
        >
          <ListItem
            title="Sync with Turso"
            trailing={<Switch value={settings.syncEnabled} onChange={setEnabled} />}
          />
          <TextField
            label="Server"
            value={settings.serverUrl}
            placeholder="http://localhost:8788"
            // A new server starts over from the beginning of its history.
            onChangeText={(serverUrl) => void saveSettings({ serverUrl, cursor: 0 })}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            returnKeyType="done"
            clearButton
          />
        </Section>
        {settings.syncEnabled ? (
          <>
            <Section header="Status">
              <ListItem title="Last synced" trailing={lastSynced(status.lastSyncedAt)} />
              <ListItem title="Waiting to sync" trailing={String(status.pending)} />
              {status.failed > 0 ? <ListItem title="Couldn't sync" trailing={String(status.failed)} /> : null}
            </Section>
            <Section>
              <Button
                title="Sync Now"
                loading={busy}
                disabled={busy}
                ios={{ variant: "plain" }}
                android={{ variant: "text" }}
                onPress={() => void syncNow().catch(() => {})}
              />
            </Section>
          </>
        ) : null}
      </Page>
    );
  },
});

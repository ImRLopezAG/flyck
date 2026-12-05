import { useEffect, useState } from "react";
import { createFileRoute } from "nitro-router";
import { requestPermission, schedule } from "nitro-router/notifications";
import { Button, Section, Switch, ListItem, ScrollView } from "nitro-router/ui";
import { ScrollViewContent, View } from "nitro-ui-renderer";
import { Text } from "../../../Text";
import { appLock, auth, setAppLock } from "../../../auth";
import { AppLockRollbackError } from "../../../appLock";
import { Screen } from "../../../components";
import { errorText } from "../../../logic";

/**
 * Schedules a local notification standing in for a push from the server: tapping it opens the
 * chat, and its Reply action sends the typed text.
 */
const simulateIncoming = (chat: string) =>
  schedule({
    title: `New message in chat ${chat}`,
    body: "Are you coming tonight?",
    to: "/chats/$id",
    params: { id: chat },
    trigger: { seconds: 5 },
    actions: [{ id: "reply", title: "Reply", textInput: { placeholder: "Message" } }],
  });

export const Route = createFileRoute("/_authed/settings/")({
  screen: { title: "Settings" },
  component: function Settings() {
    const [user, setUser] = useState(auth.state().user);
    const [locked, setLocked] = useState(appLock.enabled);
    const [status, setStatus] = useState<string | undefined>();
    useEffect(() => auth.subscribe((state) => setUser(state.user)), []);
    const run = (label: string, action: () => Promise<unknown>, onError?: (error: unknown) => void) =>
      void action().then(
        () => setStatus(label),
        (error: unknown) => {
          onError?.(error);
          setStatus(errorText(error, "That did not work."));
        },
      );
    return (
      <ScrollView>
        <ScrollViewContent>
          <Screen scrolls>
            <Section header="Account">
              <ListItem
                title={typeof user?.name === "string" ? user.name : (user?.id ?? "Signed out")}
                subtitle="Signed in with the dev provider"
              />
            </Section>
            <Section header="Security" footer="Locks on cold start and after 30 seconds in the background.">
              <ListItem
                title="App lock"
                trailing={
                  <Switch
                    value={locked}
                    onChange={(next: boolean) => {
                      setLocked(next);
                      // A device without an enrolled biometric cannot turn the lock on: show it off again.
                      // If the rollback did not finish, show the setting the runtime actually has.
                      run(
                        next ? "App lock on" : "App lock off",
                        () => setAppLock(next),
                        (error) => setLocked(error instanceof AppLockRollbackError ? error.enabled : !next),
                      );
                    }}
                  />
                }
              />
            </Section>
            <Section header="Notifications" footer="A local notification stands in for a push from the server.">
              <ListItem title="Allow notifications" onPress={() => run("Permission asked", requestPermission)} />
              <ListItem
                title="Message in chat 1 in 5 s"
                onPress={() => run("Scheduled for chat 1", () => simulateIncoming("1"))}
              />
              <ListItem
                title="Message in chat 2 in 5 s"
                onPress={() => run("Scheduled for chat 2", () => simulateIncoming("2"))}
              />
            </Section>
            {/* Sign out is the one action outside the sections, set apart from the list above it. */}
            <View layout={{ marginTop: 16 }}>
              <Button title="Sign out" role="destructive" onPress={() => run("Signed out", () => auth.signOut())} />
            </View>
            {status === undefined ? null : <Text>{status}</Text>}
          </Screen>
        </ScrollViewContent>
      </ScrollView>
    );
  },
});

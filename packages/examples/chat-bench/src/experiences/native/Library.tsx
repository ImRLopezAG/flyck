import { AdaptivePanes, Button, Form, ListItem, Section, SwipeActions, useAdaptiveLayout } from "@flyck/ui";
import { useNetwork, useSyncStatus } from "flyck/state";
import { ScrollView, ScrollViewContent, View } from "nitro-ui-renderer";
import { useState } from "react";
import { ExportActivity } from "./ExportActivity";
import { Entrance, feedback } from "./Feedback";
import { syncLabel } from "./status";
import { Unlock } from "./Unlock";

export function SyncIndicator() {
  const network = useNetwork();
  const status = useSyncStatus();
  return (
    <ListItem
      title={syncLabel(network.isConnected, status)}
      subtitle={
        network.isConnected
          ? network.isExpensive
            ? "Metered connection"
            : "Connected to the network"
          : "Waiting for a connection"
      }
    />
  );
}

const samples = [
  { title: "Private note", subtitle: "Biometrics and passcode", Screen: Unlock },
  { title: "Live Activity", subtitle: "Export progress", Screen: ExportActivity },
  { title: "Synchronization", subtitle: "Network and queued changes", Screen: SyncIndicator },
];

function ExamplesButton({ onPress }: { onPress: () => void }) {
  const { expanded } = useAdaptiveLayout();
  return expanded ? null : <Button title="All examples" onPress={onPress} />;
}

export function Library() {
  const [selected, select] = useState(samples[0]!);
  const [pinned, pin] = useState<typeof selected>();
  const [active, show] = useState<"primary" | "detail">("primary");
  const ordered = pinned ? [pinned, ...samples.filter((sample) => sample !== pinned)] : samples;
  function toggle(sample: typeof selected) {
    pin(pinned === sample ? undefined : sample);
    feedback("select");
  }
  const { Screen } = selected;
  return (
    <AdaptivePanes
      active={active}
      layout={{ flex: 1 }}
      primary={
        <ScrollView>
          <ScrollViewContent>
            <Form>
              <Section header="Native examples">
                {ordered.map((sample) => (
                  <SwipeActions
                    key={sample.title}
                    fullSwipe={false}
                    trailing={[{ title: pinned === sample ? "Unpin" : "Pin", onPress: () => toggle(sample) }]}
                  >
                    <ListItem
                      title={sample.title}
                      subtitle={sample.subtitle}
                      disclosure
                      trailing={pinned === sample ? "Pinned" : undefined}
                      onPress={() => {
                        select(sample);
                        show("detail");
                        feedback("select");
                      }}
                    />
                  </SwipeActions>
                ))}
              </Section>
              <Section header="Sync status">
                <SyncIndicator />
              </Section>
            </Form>
          </ScrollViewContent>
        </ScrollView>
      }
      detail={
        <Entrance key={selected.title} preset="reveal">
          <ScrollView>
            <ScrollViewContent>
              <View layout={{ padding: 16, gap: 12 }}>
                <ExamplesButton onPress={() => show("primary")} />
                <Screen />
                <Button
                  title={pinned === selected ? "Unpin example" : "Pin example"}
                  onPress={() => toggle(selected)}
                />
              </View>
            </ScrollViewContent>
          </ScrollView>
        </Entrance>
      }
    />
  );
}

import { useSyncExternalStore } from "react";
import { createFileRoute } from "nitro-router";
import { Text } from "nitro-ui-renderer";
import { Button } from "../../../components/Button";
import { Screen } from "../../../components/Screen";

// An unsaved draft keeps its screen: back, a back swipe and Android Back only count an attempt.
let draft = { saved: false, attempts: 0 };
const listeners = new Set<() => void>();
const set = (next: Partial<typeof draft>) => {
  draft = { ...draft, ...next };
  listeners.forEach((listener) => listener());
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const Route = createFileRoute("/_tabs/a/draft")({
  screen: { title: "Draft" },
  onEnter: () => set({ saved: false, attempts: 0 }),
  onBeforeRemove: (event) => {
    if (draft.saved) return;
    event.preventDefault();
    set({ attempts: draft.attempts + 1 });
  },
  component: function Draft() {
    const current = useSyncExternalStore(subscribe, () => draft);
    return (
      <Screen>
        <Text>{current.saved ? "saved" : "unsaved"}</Text>
        <Text>{`blocked attempts: ${current.attempts}`}</Text>
        <Button label="Save" onPress={() => set({ saved: true })} />
      </Screen>
    );
  },
});

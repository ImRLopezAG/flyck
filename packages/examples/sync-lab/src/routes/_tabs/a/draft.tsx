import { useSyncExternalStore } from "react";
import { createFileRoute, useNavigate } from "nitro-router";
import { Text } from "../../../components/Text";
import { Button } from "../../../components/Button";
import { Screen } from "../../../components/Screen";

// An unsaved draft keeps its screen: back, a back swipe and Android Back only count an attempt.
// The last blocked attempt can be approved later; once another screen covers the draft, the
// approval is dropped.
let draft = { saved: false, attempts: 0 };
let approveLast: (() => void) | undefined;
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
    approveLast = event.proceed;
    set({ attempts: draft.attempts + 1 });
  },
  component: function Draft() {
    const current = useSyncExternalStore(subscribe, () => draft);
    const navigate = useNavigate();
    return (
      <Screen>
        <Text>{current.saved ? "saved" : "unsaved"}</Text>
        <Text>{`blocked attempts: ${current.attempts}`}</Text>
        <Button label="Save" onPress={() => set({ saved: true })} />
        <Button label="Approve last attempt" onPress={() => approveLast?.()} />
        <Button label="Approve in 2 s" onPress={() => setTimeout(() => approveLast?.(), 2000)} />
        <Button label="Open message 7" onPress={() => void navigate({ to: "/a/$id", params: { id: "7" } })} />
      </Screen>
    );
  },
});

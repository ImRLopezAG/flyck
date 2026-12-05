import { useState } from "react";
import { createFileRoute, useRouter, useSheet } from "nitro-router";
import { Text } from "../components/Text";
import { Button } from "../components/Button";
import { Screen } from "../components/Screen";

/** How many times the user tried to close the filters sheet, for the device check. */
let removeAttempts = 0;

// A dismissible sheet: swipe-down asks `onBeforeRemove` first. `?detent=large` opens it at large.
export const Route = createFileRoute("/search-filters")({
  presentation: "sheet",
  sheet: { detents: ["medium", "large"], grabber: true, cornerRadius: 24 },
  validateSearch: (search: Record<string, unknown>) => ({
    detent: search.detent === "large" || search.detent === "medium" ? search.detent : undefined,
  }),
  onBeforeRemove: () => {
    removeAttempts += 1;
  },
  screen: { title: "Filters" },
  component: function Filters() {
    const { detent, setDetent } = useSheet();
    const router = useRouter();
    const [attempts, setAttempts] = useState(removeAttempts);
    return (
      <Screen>
        <Text>{`detent ${String(detent)} · beforeRemove ${attempts}`}</Text>
        <Button label="Medium" onPress={() => setDetent("medium")} />
        <Button label="Large" onPress={() => setDetent("large")} />
        <Button label="Refresh count" onPress={() => setAttempts(removeAttempts)} />
        <Button label="Close" onPress={() => router.history.back()} />
      </Screen>
    );
  },
});

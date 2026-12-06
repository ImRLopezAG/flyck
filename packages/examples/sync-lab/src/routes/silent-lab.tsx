import { createFileRoute } from "nitro-router";
import { Text } from "../components/Text";
import { Screen } from "../components/Screen";
import { useEventLog } from "../eventLog";

// Device checks for silent pushes. `myapp://silent-lab` opens it. Send a push with `{ "n": 1 }` as
// its custom data (`content-available` on iOS, a data-only message on Android) and watch the log
// below, or the device log, for `silent push: start` and `done`.
export const Route = createFileRoute("/silent-lab")({
  screen: { title: "Silent push lab" },
  component: function SilentLab() {
    const lines = useEventLog().filter((line) => line.startsWith("silent:"));
    return (
      <Screen>
        <Text>{`silent pushes handled: ${lines.filter((line) => line.startsWith("silent:done")).length}`}</Text>
        {lines.map((line, index) => (
          <Text key={index}>{line}</Text>
        ))}
      </Screen>
    );
  },
});

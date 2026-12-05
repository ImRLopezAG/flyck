import { createFileRoute } from "nitro-router";
import { Text } from "../components/Text";
import { Screen } from "../components/Screen";

// Asks for Face ID or a fingerprint on every entry, from the biometric lab or through
// myapp://biometric-payments. A cancel stays on the lab, or goes home for the deep link.
export const Route = createFileRoute("/biometric-payments")({
  biometric: { prompt: "Open payments" },
  screen: { title: "Payments" },
  component: () => (
    <Screen>
      <Text>payments: unlocked</Text>
    </Screen>
  ),
});

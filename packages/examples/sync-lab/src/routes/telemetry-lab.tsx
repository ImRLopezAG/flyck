import { useState } from "react";
import { createFileRoute } from "nitro-router";
import { telemetry } from "nitro-router/telemetry";
import { Text } from "../components/Text";
import { Button } from "../components/Button";
import { Screen } from "../components/Screen";

/** Throws from a named function, so the reported stack has a frame to map. */
function failLabAction(): never {
  throw new Error("Telemetry lab error");
}

// Device checks for telemetry consent and delivery. `myapp://telemetry-lab` opens it. Consent
// starts off; the Sentry DSN and PostHog host in .env point at a local mock server.
export const Route = createFileRoute("/telemetry-lab")({
  screen: { title: "Telemetry lab" },
  component: function TelemetryLab() {
    const [consent, setConsent] = useState("off (default)");
    const [sent, setSent] = useState(0);
    return (
      <Screen>
        <Text>{`consent: ${consent}`}</Text>
        <Text>{`events tracked: ${sent}`}</Text>
        <Button label="Grant consent" onPress={() => (telemetry.setConsent(true), setConsent("on"))} />
        <Button label="Revoke consent" onPress={() => (telemetry.setConsent(false), setConsent("off"))} />
        <Button
          label="Track an event"
          onPress={() => (telemetry.track("lab_event", { n: sent + 1 }), setSent(sent + 1))}
        />
        <Button label="Throw a JS error" onPress={() => setTimeout(failLabAction, 0)} />
        <Button label="Throw in the press handler" onPress={failLabAction} />
        <Button label="Reject a promise" onPress={() => void Promise.reject(new Error("Telemetry lab rejection"))} />
        <Button label="Flush" onPress={() => void telemetry.flush()} />
      </Screen>
    );
  },
});

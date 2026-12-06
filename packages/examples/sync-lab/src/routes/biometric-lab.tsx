import { useEffect, useState } from "react";
import { createFileRoute, useNavigate } from "nitro-router";
import { biometrics, secureStore, useLockState, type BiometricStatus } from "nitro-router/auth";
import { Text } from "../components/Text";
import { Button } from "../components/Button";
import { Screen } from "../components/Screen";
import { BIOMETRIC_ENABLED, BIOMETRIC_USER, biometricLab, labAuth } from "../labAuth";

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

// Biometric unlock: turn the lock on, sign in (kept across launches), then background the app
// for over 10 s or cold-start it to see the lock screen. "Payments" asks on every entry, also
// through myapp://biometric-payments. Enroll a new face or finger to see the session end.
export const Route = createFileRoute("/biometric-lab")({
  screen: { title: "Biometric lab" },
  component: function BiometricLab() {
    const lock = labAuth.lock!;
    const { status: lockStatus } = useLockState(lock);
    const navigate = useNavigate();
    const [status, setStatus] = useState<BiometricStatus | string>("…");
    const [result, setResult] = useState("idle");
    const [enabled, setEnabled] = useState(biometricLab.enabled);
    const [user, setUser] = useState(labAuth.state().user?.id ?? "signed out");
    useEffect(() => {
      biometrics.status().then(setStatus, (error: unknown) => setStatus(`failed: ${message(error)}`));
      return labAuth.subscribe((state) => setUser(state.user?.id ?? "signed out"));
    }, []);
    const toggle = async () => {
      biometricLab.enabled = !biometricLab.enabled;
      setEnabled(biometricLab.enabled);
      await secureStore.set(BIOMETRIC_ENABLED, biometricLab.enabled ? "1" : "0");
      await lock.refresh();
    };
    return (
      <Screen>
        <Text>{`status: ${typeof status === "string" ? status : JSON.stringify(status)}`}</Text>
        <Text>{`lock: ${enabled ? "on" : "off"} (${lockStatus}), user: ${user}`}</Text>
        <Text>{`result: ${result}`}</Text>
        <Button label={enabled ? "Turn the lock off" : "Turn the lock on"} onPress={() => void toggle()} />
        <Button
          label="Sign in as ada (kept)"
          onPress={() => {
            void secureStore
              .set(BIOMETRIC_USER, "ada")
              .then(() => labAuth.signIn({ id: "ada" }))
              .then(() => setResult("signed in"))
              .catch((error: unknown) => setResult(`failed: ${message(error)}`));
          }}
        />
        <Button label="Sign out" onPress={() => void labAuth.signOut().then(() => setResult("signed out"))} />
        <Button label="Lock now" onPress={() => lock.lock()} />
        <Button
          label="Authenticate"
          onPress={() => {
            biometrics
              .authenticate({ prompt: "Check biometrics" })
              .then(setResult, (error: unknown) => setResult(`failed: ${message(error)}`));
          }}
        />
        <Button label="Open payments (asks each time)" onPress={() => void navigate({ to: "/biometric-payments" })} />
      </Screen>
    );
  },
});

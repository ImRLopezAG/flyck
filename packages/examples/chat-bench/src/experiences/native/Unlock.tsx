import { useEffect, useRef, useState } from "react";
import { biometrics, type BiometricResult } from "@flyck/auth";
import { Button, ListItem } from "@flyck/ui";
import { useIsFocused } from "flyck";
import { useAppStateEffect } from "flyck/state";
import { feedback } from "./Feedback";

const messages = {
  locked: "Confirm your identity to view this sample note.",
  checking: "Waiting for the system prompt…",
  success: "Unlocked · Your booking reference is STUDIO-42.",
  cancel: "Authentication cancelled. Your note is still locked.",
  lockout: "Too many attempts. Try your device passcode.",
  unavailable: "Biometrics unavailable. Check enrollment or try your device passcode.",
};

export function Unlock() {
  const [state, setState] = useState<BiometricResult | "locked" | "checking">("locked");
  const focused = useIsFocused();
  const generation = useRef(0);
  const busy = useRef(false);
  useEffect(
    () => () => {
      generation.current++;
    },
    [],
  );
  useEffect(() => {
    if (!focused) {
      generation.current++;
      setState("locked");
    }
  }, [focused]);
  useAppStateEffect((next) => {
    if (next === "background") {
      generation.current++;
      setState("locked");
    }
  });

  async function unlock(allowDeviceCredential: boolean) {
    if (busy.current) return;
    busy.current = true;
    const attempt = ++generation.current;
    setState("checking");
    try {
      const result = await biometrics.authenticate({ prompt: "Unlock your Studio note", allowDeviceCredential });
      if (attempt !== generation.current) return;
      setState(result);
      if (result !== "cancel") feedback(result === "success" ? "success" : "error");
    } catch {
      if (attempt === generation.current) setState("unavailable");
    } finally {
      busy.current = false;
    }
  }

  return (
    <>
      <ListItem title="Private note" subtitle={messages[state]} />
      {state === "success" ? (
        <Button title="Lock note" onPress={() => setState("locked")} />
      ) : (
        <>
          <Button title="Use biometrics" disabled={state === "checking"} onPress={() => void unlock(false)} />
          <Button title="Allow device passcode" disabled={state === "checking"} onPress={() => void unlock(true)} />
        </>
      )}
    </>
  );
}

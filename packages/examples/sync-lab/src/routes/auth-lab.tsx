import { useState } from "react";
import { createFileRoute } from "nitro-router";
import { openAuthSession } from "nitro-router/auth";
import { Text } from "../components/Text";
import { Button } from "../components/Button";
import { Screen } from "../components/Screen";

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

// The native sign-in sheet: ASWebAuthenticationSession on iOS, a Custom Tab on Android. A page on
// http://localhost:8099 (forwarded to the emulator) redirects to myapp://auth/callback, which must
// come back here as the session's result and never show as a screen. `myapp://auth-lab` opens it.
export const Route = createFileRoute("/auth-lab")({
  screen: { title: "Auth lab" },
  component: function AuthLab() {
    const [result, setResult] = useState("idle");
    return (
      <Screen>
        <Text>{`auth: ${result}`}</Text>
        <Button
          label="Sign in with the native session"
          onPress={() => {
            setResult("open…");
            openAuthSession("http://localhost:8099/", { callback: "myapp://auth/callback" })
              .then(setResult)
              .catch((error: unknown) => setResult(`failed: ${message(error)}`));
          }}
        />
      </Screen>
    );
  },
});

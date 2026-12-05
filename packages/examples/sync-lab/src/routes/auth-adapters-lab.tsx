import { useState } from "react";
import { createFileRoute } from "nitro-router";
import { createOidcAdapter } from "nitro-router/auth/oidc";
import { Text } from "../components/Text";
import { Button } from "../components/Button";
import { Screen } from "../components/Screen";

// Point a local OIDC test provider at this client and allow myapp://auth/callback.
const adapter = createOidcAdapter({
  issuer: "http://localhost:8099",
  clientId: "sync-lab",
  redirectUri: "myapp://auth/callback",
  postLogoutRedirectUri: "myapp://auth/logout",
  allowInsecureLocalhost: true,
});
export const Route = createFileRoute("/auth-adapters-lab")({
  screen: { title: "Auth adapters" },
  component: function AuthAdaptersLab() {
    const [status, setStatus] = useState("signed out");
    const run = (action: () => Promise<string>) => {
      void action().then(setStatus, () => setStatus("request failed"));
    };
    return (
      <Screen>
        <Text>{`OIDC: ${status}`}</Text>
        <Button
          label="Sign in to local provider"
          onPress={() => run(async () => ((await adapter.signIn()) ? "signed in" : "cancelled"))}
        />
        <Button
          label="Refresh session"
          onPress={() => run(async () => ((await adapter.getToken()) ? "token available" : "signed out"))}
        />
        <Button
          label="Sign out of provider"
          onPress={() =>
            run(async () => {
              await adapter.signOut();
              return "signed out";
            })
          }
        />
      </Screen>
    );
  },
});

import { useState } from "react";
import { createFileRoute } from "nitro-router";
import { Button } from "nitro-router/ui";
import { auth } from "../auth";
import { Screen } from "../components";
import { errorText } from "../logic";
import { Text } from "nitro-ui-renderer";

// A signed-out deep link lands here with its target in `?redirect=`; after sign-in the router
// continues there by itself.
export const Route = createFileRoute("/login")({
  validateSearch: (search: Record<string, unknown>) => ({
    redirect: typeof search.redirect === "string" ? search.redirect : undefined,
  }),
  screen: { title: "Sign in" },
  component: function Login() {
    const { redirect } = Route.useSearch();
    const [status, setStatus] = useState<string | undefined>();
    const signIn = () => {
      setStatus("Opening the sign-in page…");
      auth.signIn().then(
        (state) => setStatus(state.status === "signedIn" ? undefined : "Sign-in was cancelled."),
        (error: unknown) => setStatus(errorText(error, "Sign-in failed.")),
      );
    };
    return (
      <Screen>
        <Text>Sign in to read and send messages.</Text>
        {redirect === undefined ? null : <Text>{`You will continue to ${redirect}.`}</Text>}
        <Button title="Sign in" ios={{ variant: "prominent" }} onPress={signIn} />
        {status === undefined ? null : <Text>{status}</Text>}
      </Screen>
    );
  },
});

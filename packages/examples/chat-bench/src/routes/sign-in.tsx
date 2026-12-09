import { createFileRoute } from "flyck";
import { Button, Form, Section, TextField } from "@flyck/ui";
import { ScrollView, ScrollViewContent, Text, View } from "nitro-ui-renderer";
import { useState } from "react";
import { auth, CODE_LENGTH, SignInError, validateSignIn } from "../app/session";
import { ACCENT } from "../app/ui";

// Sign-in to the local provider: a phone number, then any 6-digit code. A signed-out deep link
// lands here with its target in `?redirect=`; after sign-in the router continues there by itself.
export const Route = createFileRoute("/sign-in")({
  validateSearch: (search: Record<string, unknown>): { redirect?: string } =>
    typeof search.redirect === "string" ? { redirect: search.redirect } : {},
  screen: { title: "Flyck Chat", headerLargeTitle: true },
  component: function SignIn() {
    const [phone, setPhone] = useState("");
    const [code, setCode] = useState("");
    const [error, setError] = useState<SignInError | undefined>();
    const [busy, setBusy] = useState(false);
    const submit = () => {
      const invalid = validateSignIn({ phone, code });
      setError(invalid);
      if (invalid !== undefined) return;
      setBusy(true);
      auth.signIn({ phone, code }).then(
        () => setBusy(false),
        (reason: unknown) => {
          setBusy(false);
          if (reason instanceof SignInError) setError(reason);
        },
      );
    };
    return (
      <ScrollView>
        <ScrollViewContent>
          <View layout={{ paddingHorizontal: 20, paddingTop: 8, gap: 6 }}>
            <Text fontSize={17}>Sign in with your phone number to read and send messages.</Text>
            <Text fontSize={15} color={ACCENT}>
              {`This demo has no server: any number and any ${CODE_LENGTH}-digit code work.`}
            </Text>
          </View>
          <Form>
            <Section header="Phone number">
              <TextField
                value={phone}
                label="Phone number"
                placeholder="+1 555 0100 100"
                keyboardType="phone"
                autoComplete="tel"
                returnKeyType="next"
                {...(error?.field === "phone" ? { error: error.message } : {})}
                onChangeText={(text) => {
                  setPhone(text);
                  setError(undefined);
                }}
              />
            </Section>
            <Section header="Verification code" footer={`Enter the ${CODE_LENGTH}-digit code sent by SMS.`}>
              <TextField
                value={code}
                label="Code"
                placeholder="123456"
                keyboardType="number"
                autoComplete="oneTimeCode"
                returnKeyType="go"
                {...(error?.field === "code" ? { error: error.message } : {})}
                onChangeText={(text) => {
                  setCode(text);
                  setError(undefined);
                }}
                onSubmit={submit}
              />
            </Section>
          </Form>
          <View layout={{ paddingHorizontal: 20, paddingVertical: 12 }}>
            <Button
              title={busy ? "Signing in…" : "Sign in"}
              ios={{ variant: "prominent", size: "large" }}
              android={{ variant: "filled" }}
              disabled={busy}
              layout={{ alignSelf: "stretch" }}
              onPress={submit}
            />
          </View>
        </ScrollViewContent>
      </ScrollView>
    );
  },
});

import { useT } from "@flyck/i18n";
import { createFileRoute, useRouter } from "flyck";
import { Alert, Button, Form, Section, TextField } from "@flyck/ui";
import { ScrollView, ScrollViewContent, View } from "nitro-ui-renderer";
import { useState } from "react";
import { phoneDigits } from "../../../app/signIn";

// Calls › Keypad: a number in a native phone field, which brings up the system's dial pad
// keyboard, and Call. The app places no real calls.
export const Route = createFileRoute("/_tabs/calls/keypad")({
  screen: ({ t }) => ({ title: t("Keypad") }),
  component: function Keypad() {
    const t = useT();
    const router = useRouter();
    const [number, setNumber] = useState("");
    const ready = phoneDigits(number).length >= 3;
    const call = () =>
      void Alert.show({
        title: t("Calling {number}…", { number }),
        message: t("This demo places no real calls."),
        actions: [{ title: t("End call"), role: "destructive", onPress: () => router.history.back() }],
      });
    return (
      <ScrollView>
        <ScrollViewContent>
          <Form>
            <Section header={t("Phone number")}>
              <TextField
                value={number}
                label={t("Phone number")}
                placeholder="+1 555 0100 100"
                keyboardType="phone"
                autoComplete="tel"
                autoFocus
                returnKeyType="go"
                onChangeText={setNumber}
                onSubmit={() => ready && call()}
              />
            </Section>
          </Form>
          <View layout={{ paddingHorizontal: 20, paddingVertical: 12 }}>
            <Button
              title={t("Call")}
              icon="phone.fill"
              ios={{ variant: "prominent", size: "large" }}
              android={{ variant: "filled" }}
              disabled={!ready}
              layout={{ alignSelf: "stretch" }}
              onPress={call}
            />
          </View>
        </ScrollViewContent>
      </ScrollView>
    );
  },
});

import { Platform } from "nitro-ui-core";
import { createFileRoute, useTheme } from "nitro-router";
import {
  ActionSheet,
  Alert,
  BottomSheet,
  Button,
  DatePicker,
  Form,
  HStack,
  IconButton,
  ListItem,
  ScrollView,
  Section,
  SegmentedControl,
  Switch,
  TextField,
  VStack,
} from "nitro-router/ui";
import { ScrollViewContent, Text, useSafeAreaInsets, View } from "nitro-ui-renderer";
import { useState } from "react";

const IOS_VARIANTS = ["plain", "bordered", "tinted", "prominent", "glass"] as const;
const ANDROID_VARIANTS = ["text", "outlined", "tonal", "filled"] as const;
type Variant = (typeof IOS_VARIANTS)[number] | (typeof ANDROID_VARIANTS)[number];

/** One row of the button matrix: a variant enabled, disabled, destructive and destructive disabled. */
function ButtonRow({ variant }: { variant: Variant }) {
  const style = Platform.OS === "ios" ? { ios: { variant } as never } : { android: { variant } as never };
  return (
    <VStack spacing={4}>
      <Text fontSize={13}>{variant}</Text>
      <HStack spacing={8} layout={{ flexWrap: "wrap" }}>
        <Button title="Save" {...style} />
        <Button title="Save" disabled {...style} />
        <Button title="Delete" role="destructive" {...style} />
        <Button title="Delete" role="destructive" disabled {...style} />
        <Button title="Sync" loading {...style} />
      </HStack>
    </VStack>
  );
}

// Native controls, forms and theming side by side: every button variant and state, a sign-in form
// with autofill and an error, a growing composer, pickers, an action sheet and a sheet.
export const Route = createFileRoute("/conformance")({
  screen: { title: "Native conformance" },
  keyboard: { avoid: "inset", dismissOnScroll: "interactive" },
  component: function Conformance() {
    const insets = useSafeAreaInsets();
    const { colors } = useTheme();
    const [segment, setSegment] = useState(0);
    const [when, setWhen] = useState(() => new Date(Date.UTC(2026, 11, 4, 12)));
    const [user, setUser] = useState("");
    const [password, setPassword] = useState("");
    const [email, setEmail] = useState("ada@");
    const [message, setMessage] = useState("");
    const [wifi, setWifi] = useState(true);
    const [sheet, setSheet] = useState(false);
    const [result, setResult] = useState("none");
    const variants = Platform.OS === "ios" ? IOS_VARIANTS : ANDROID_VARIANTS;
    const emailError = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) ? undefined : "Enter an address like name@example.com.";
    return (
      <View layout={{ flex: 1 }}>
        <ScrollView layout={{ flex: 1 }}>
          <ScrollViewContent>
            <Form
              layout={{ paddingTop: Platform.OS === "ios" ? 16 : insets.top + 16, paddingBottom: insets.bottom + 24 }}
            >
              <Section header="Sign in" footer="Autofill offers saved usernames and passwords.">
                <TextField
                  value={user}
                  onChangeText={setUser}
                  label="Username"
                  placeholder="name@example.com"
                  autoComplete="username"
                  autoCapitalize="none"
                  autoCorrect={false}
                  returnKeyType="next"
                />
                <TextField
                  value={password}
                  onChangeText={setPassword}
                  label="Password"
                  placeholder="Required"
                  secure
                  autoComplete="password"
                  returnKeyType="next"
                />
                <TextField
                  value={email}
                  onChangeText={setEmail}
                  label="Email"
                  autoComplete="email"
                  autoCapitalize="none"
                  clearButton
                  error={emailError}
                  helper="We send a confirmation here."
                />
              </Section>
              <Section header="Buttons" footer="Enabled, disabled, destructive, destructive disabled, loading.">
                <VStack spacing={12} layout={{ padding: 16 }}>
                  {variants.map((variant) => (
                    <ButtonRow key={variant} variant={variant} />
                  ))}
                  <Button title="Default button" />
                  <Button
                    title="Full-width prominent"
                    ios={{ variant: "prominent", size: "large" }}
                    android={{ variant: "filled" }}
                    layout={{ alignSelf: "stretch" }}
                  />
                  <Button
                    title="Full-width plain"
                    ios={{ variant: "plain" }}
                    android={{ variant: "text" }}
                    layout={{ alignSelf: "stretch" }}
                  />
                </VStack>
              </Section>
              <Section header="Rows">
                <ListItem
                  title="Wi-Fi"
                  icon={{ ios: "wifi", android: "ic_menu_compass" }}
                  trailing={<Switch value={wifi} title="Wi-Fi" onChange={setWifi} />}
                />
                <ListItem title="Language" trailing="English" onPress={() => setResult("Language")} disclosure />
                <ListItem title="About" subtitle="Version 1.0" onPress={() => setResult("About")} disclosure />
              </Section>
              <Section header="Date and time">
                <ListItem title="Date" trailing={<DatePicker value={when} mode="date" onChange={setWhen} />} />
                <ListItem title="Time" trailing={<DatePicker value={when} mode="time" onChange={setWhen} />} />
              </Section>
              <Section header="Pickers and sheets">
                <VStack spacing={12} layout={{ padding: 16 }}>
                  <SegmentedControl segments={["Day", "Week", "Month"]} selectedIndex={segment} onChange={setSegment} />
                  <Button
                    title="Action sheet"
                    onPress={() =>
                      void ActionSheet.show({
                        title: "Delete this note?",
                        message: "It is removed from all your devices.",
                        actions: [
                          { title: "Delete", role: "destructive" },
                          { title: "Archive" },
                          { title: "Cancel", role: "cancel" },
                        ],
                      }).then((action) => setResult(action?.title ?? "dismissed"))
                    }
                  />
                  <Button
                    title="Alert"
                    onPress={() =>
                      void Alert.show({
                        title: "Discard draft?",
                        message: "Your changes are not saved.",
                        actions: [
                          { title: "Keep editing", role: "cancel" },
                          { title: "Discard", role: "destructive" },
                        ],
                      }).then((action) => setResult(action?.title ?? "dismissed"))
                    }
                  />
                  <Button title="Bottom sheet" onPress={() => setSheet(true)} />
                  <Text>{`Last: ${result}`}</Text>
                </VStack>
              </Section>
            </Form>
            <BottomSheet open={sheet} onDismiss={() => setSheet(false)}>
              <VStack spacing={12} layout={{ padding: 16 }}>
                <Text fontSize={20}>Sheet content</Text>
                <Text>Pinned to the sheet's top leading corner.</Text>
                <Button title="Close" onPress={() => setSheet(false)} />
              </VStack>
            </BottomSheet>
          </ScrollViewContent>
        </ScrollView>
        {/* Docked under the list, so the keyboard inset lifts it above the keyboard. */}
        <HStack
          spacing={8}
          layout={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 8 + insets.bottom, alignItems: "flex-end" }}
          style={{ background: colors.background, borderColor: colors.border }}
        >
          <View
            layout={{
              flex: 1,
              paddingHorizontal: Platform.OS === "ios" ? 12 : 16,
              minHeight: 36,
              justifyContent: "center",
            }}
            style={{ background: colors.card, cornerRadius: Platform.OS === "ios" ? 18 : 24 }}
          >
            <TextField
              value={message}
              onChangeText={setMessage}
              placeholder="Message"
              multiline={{ maxLines: 4 }}
              borderless
            />
          </View>
          {/* The send button shows once there is something to send, as in Messages. */}
          {message.trim() === "" ? null : (
            <IconButton
              title="Send"
              icon="arrow.up"
              ios={{ variant: "prominent", size: "small" }}
              android={{ icon: "ic_nitro_router_send", variant: "filled" }}
              layout={{ width: 36, height: 36, minWidth: 36, minHeight: 36 }}
              onPress={() => setMessage("")}
            />
          )}
        </HStack>
      </View>
    );
  },
});

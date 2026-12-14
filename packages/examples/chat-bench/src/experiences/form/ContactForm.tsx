import { Motion, motionPresets } from "flyck/motion";
import { Alert, Button, Form, Picker, ScrollView, Section, Switch, TextField, type TextFieldHandle } from "@flyck/ui";
import { useScaledFontSize } from "flyck/kit";
import { ScrollViewContent, Text, useColorScheme, useSafeAreaInsets } from "nitro-ui-renderer";
import { useRef, useState, type ComponentType, type ReactNode } from "react";
import { groups, validateContact, type Contact } from "./contact";

export type FrameProps = { children: ReactNode; actions?: boolean };

const blank: Contact = { name: "", email: "", group: groups[0], favorite: false };

export function ContactForm({ Frame }: { Frame: ComponentType<FrameProps> }) {
  const [draft, setDraft] = useState(blank);
  const [saved, setSaved] = useState<Contact>();
  const [attempted, setAttempted] = useState(false);
  const [failed, setFailed] = useState(false);
  const name = useRef<TextFieldHandle>(null);
  const email = useRef<TextFieldHandle>(null);
  const scaled = useScaledFontSize();
  const dark = useColorScheme() === "dark";
  const insets = useSafeAreaInsets();
  const result = validateContact(draft);
  const errors = attempted && !result.valid ? result.errors : undefined;

  async function review() {
    setFailed(false);
    setAttempted(true);
    if (!result.valid) {
      const fields = { name, email };
      fields[result.first].current?.focus();
      return;
    }
    const { contact } = result;
    const save = { title: "Save" };
    try {
      const choice = await Alert.show({
        title: "Save this contact?",
        message: [contact.name, contact.email, contact.group, contact.favorite ? "Favorite" : "Standard"].join("\n"),
        actions: [{ title: "Keep editing", role: "cancel" }, save],
      });
      if (choice === save) {
        setSaved(contact);
        setDraft(contact);
        setAttempted(false);
      }
    } catch {
      setFailed(true);
    }
  }

  return (
    <ScrollView keyboardDismissMode="onDrag">
      <ScrollViewContent>
        <Form layout={{ paddingBottom: insets.bottom + 24 }}>
          <Frame>
            <Text fontSize={scaled(14)} fontWeight="semibold" color={dark ? "#99f6e4" : "#115e59"}>
              {saved ? "Saved for this session" : "Address book"}
            </Text>
            <Text fontSize={scaled(26)} fontWeight="bold" color={dark ? "#f0fdfa" : "#042f2e"}>
              {saved?.name ?? "New contact"}
            </Text>
            <Text fontSize={scaled(16)} color={dark ? "#ccfbf1" : "#134e4a"}>
              {saved
                ? [saved.email, saved.group, ...(saved.favorite ? ["Favorite"] : [])].join(" · ")
                : "This contact stays on this screen until you leave."}
            </Text>
          </Frame>
          <Section header="Contact details">
            <TextField
              ref={name}
              label="Name"
              placeholder="Alex Rivera"
              autoComplete="name"
              autoCapitalize="words"
              returnKeyType="next"
              value={draft.name}
              onChangeText={(name) => setDraft((current) => ({ ...current, name }))}
              error={errors?.name}
            />
            <TextField
              ref={email}
              label="Email"
              placeholder="alex@example.com"
              keyboardType="email"
              autoComplete="email"
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="done"
              value={draft.email}
              onChangeText={(email) => setDraft((current) => ({ ...current, email }))}
              error={errors?.email}
            />
          </Section>
          <Section header="Group">
            <Picker
              title="Contact group"
              options={groups}
              selectedIndex={groups.indexOf(draft.group)}
              onChange={(index) => {
                const group = groups[index];
                if (group) setDraft((current) => ({ ...current, group }));
              }}
            />
            <Switch
              title="Add to favorites"
              value={draft.favorite}
              onChange={(favorite) => setDraft((current) => ({ ...current, favorite }))}
            />
          </Section>
          <Frame actions>
            {failed && (
              <Motion.View {...motionPresets.fade}>
                <Text fontSize={scaled(15)} color={dark ? "#fda4af" : "#9f1239"}>
                  Couldn’t open confirmation. Try again.
                </Text>
              </Motion.View>
            )}
            <Button title={saved ? "Review changes" : "Review contact"} onPress={() => void review()} />
            {saved && (
              <Button
                title="Revert changes"
                ios={{ variant: "plain" }}
                android={{ variant: "text" }}
                onPress={() => {
                  setDraft(saved);
                  setAttempted(false);
                  setFailed(false);
                }}
              />
            )}
          </Frame>
        </Form>
      </ScrollViewContent>
    </ScrollView>
  );
}

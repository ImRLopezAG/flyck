import { createFileRoute, notFound, useTheme, type ColorSchemePreference } from "flyck";
import { Form, ListItem, Section, SegmentedControl, Switch } from "@flyck/ui";
import { ScrollView, ScrollViewContent } from "nitro-ui-renderer";
import type { ReactNode } from "react";
import { settingsPage } from "../../app/settingsPages";
import { usePreferences, setPreference } from "../../app/preferences";

const SCHEMES: ColorSchemePreference[] = ["system", "light", "dark"];

// One settings section, pushed inside the Settings modal.
export const Route = createFileRoute("/settings/$page")({
  beforeLoad: ({ params }) => {
    if (settingsPage(params.page) === undefined) throw notFound();
  },
  screen: ({ params }) => ({ title: settingsPage(params.page)?.title ?? "" }),
  component: function SettingsSection() {
    const { page } = Route.useParams();
    return (
      <ScrollView>
        <ScrollViewContent>
          <Form>
            {PAGES[page]?.() ?? (
              <Section>
                <ListItem title="Nothing to set here yet" dimmed />
              </Section>
            )}
          </Form>
        </ScrollViewContent>
      </ScrollView>
    );
  },
});

function Toggle({
  title,
  subtitle,
  name,
}: {
  title: string;
  subtitle?: string;
  name: keyof ReturnType<typeof usePreferences>;
}) {
  const preferences = usePreferences();
  const value = preferences[name];
  return (
    <ListItem
      title={title}
      {...(subtitle === undefined ? {} : { subtitle })}
      trailing={<Switch value={value === true} onChange={(next) => setPreference(name, next as never)} />}
    />
  );
}

function Appearance() {
  const { colorScheme, setColorScheme } = useTheme();
  return (
    <Section header="Theme" footer="Kept across launches.">
      <SegmentedControl
        segments={["System", "Light", "Dark"]}
        selectedIndex={SCHEMES.indexOf(colorScheme)}
        onChange={(index) => setColorScheme(SCHEMES[index]!)}
      />
    </Section>
  );
}

const PAGES: Record<string, () => ReactNode> = {
  appearance: () => <Appearance />,
  privacy: () => (
    <>
      <Section header="Messages" footer="When off, you won't send or see read receipts.">
        <Toggle title="Read receipts" name="readReceipts" />
      </Section>
      <Section footer="Hides chats in the app switcher and blocks screenshots.">
        <Toggle title="Secure screens" name="secureScreens" />
      </Section>
    </>
  ),
  notifications: () => (
    <>
      <Section header="Messages">
        <Toggle title="Show notifications" name="messageNotifications" />
        <Toggle title="Reaction notifications" name="reactionNotifications" />
      </Section>
      <Section header="Groups">
        <Toggle title="Show notifications" name="groupNotifications" />
      </Section>
    </>
  ),
  chats: () => (
    <Section header="Chat settings">
      <Toggle title="Save to Photos" name="saveToPhotos" />
      <Toggle
        title="Keep chats archived"
        subtitle="Archived chats stay archived when a new message arrives."
        name="keepArchived"
      />
    </Section>
  ),
  account: () => (
    <Section>
      <ListItem title="Security notifications" disclosure />
      <ListItem title="Passkeys" disclosure />
      <ListItem title="Email address" disclosure />
    </Section>
  ),
  storage: () => (
    <Section header="Network">
      <Toggle title="Use less data for calls" name="lessData" />
    </Section>
  ),
  parental: () => (
    <Section footer="Limits who can message and call this account.">
      <Toggle title="Restrict contacts" name="restrictContacts" />
    </Section>
  ),
  help: () => (
    <Section>
      <ListItem title="Help centre" disclosure />
      <ListItem title="App info" subtitle="Flyck Chat, the flyck reference app" />
    </Section>
  ),
  invite: () => (
    <Section>
      <ListItem title="Share link" icon={{ ios: "square.and.arrow.up" }} />
    </Section>
  ),
};

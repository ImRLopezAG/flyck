import { setTelemetryConsent } from "../../lib/telemetry";
import { env } from "../../lib/env";
import { share } from "@flyck/share";
import { Linking } from "nitro-links";
import { Platform } from "nitro-ui-core";
import { useLocale, useT, type Locale } from "@flyck/i18n";
import { refreshFlags, useExperiment, useFlag } from "@flyck/flags";
import { createFileRoute, notFound, useRouter, useTheme, type ColorSchemePreference } from "flyck";
import { Alert, Button, Form, ListItem, Section, SegmentedControl, Switch, toast } from "@flyck/ui";
import { ScrollView, ScrollViewContent } from "nitro-ui-renderer";
import { useEffect, useState, type ReactNode } from "react";
import flags from "../../lib/flags";
import { setAppLock, signOut, useAuth } from "../modules/hooks/account";
import { clearMessages, storageUsage } from "../../lib/persist";
import { getPreferences, setPreference, usePreferences, type Preferences } from "../../lib/preferences";
import { settingsPage, type SettingsPageId } from "./modules/helpers/settings-pages";
import { formatBytes } from "./$page/modules/helpers/units";
import { notify } from "@flyck/notifications";
import { photoNotification, type PhotoWords } from "../modules/helpers/photo-messages";
import { person } from "../../lib/directory";
import { chatStore } from "../../lib/store";

const SCHEMES: ColorSchemePreference[] = ["system", "light", "dark"];
const WALLPAPERS: Preferences["wallpaper"][] = ["doodles", "plain"];
const FONT_SIZES: Preferences["fontSize"][] = ["small", "medium", "large"];
const LANGUAGES: { locale: Locale; name: string }[] = [
  { locale: "en", name: "English" },
  { locale: "es", name: "Español" },
];

// One settings section, pushed inside the Settings modal. Every control reads and writes the
// stored preferences (src/app/preferences.ts, kept in the database by src/app/persist.ts).
export const Route = createFileRoute("/settings/$page")({
  beforeLoad: ({ params }) => {
    if (settingsPage(params.page) === undefined) throw notFound();
  },
  screen: ({ params, t }) => {
    const titles: Record<SettingsPageId, string> = {
      account: t("Account"),
      privacy: t("Privacy"),
      chats: t("Chats"),
      appearance: t("Appearance"),
      notifications: t("Notifications"),
      storage: t("Storage and data"),
      language: t("Language"),
      parental: t("Parental controls"),
      developer: t("Feature flags"),
      help: t("Help and feedback"),
      invite: t("Invite a friend"),
    };
    return { title: titles[params.page as SettingsPageId] ?? "" };
  },
  component: function SettingsSection() {
    const { page } = Route.useParams();
    return (
      <ScrollView>
        <ScrollViewContent>
          <Form>{PAGES[page as SettingsPageId]()}</Form>
        </ScrollViewContent>
      </ScrollView>
    );
  },
});

type BooleanPreference = { [K in keyof Preferences]: Preferences[K] extends boolean ? K : never }[keyof Preferences];

function Toggle({ title, subtitle, name }: { title: string; subtitle?: string; name: BooleanPreference }) {
  const value = usePreferences((preferences) => preferences[name]);
  return (
    <ListItem
      title={title}
      {...(subtitle === undefined ? {} : { subtitle })}
      trailing={<Switch value={value} onChange={(next) => setPreference(name, next)} />}
    />
  );
}

function Appearance() {
  const t = useT();
  const { colorScheme, setColorScheme } = useTheme();
  const { wallpaper, fontSize } = usePreferences();
  return (
    <>
      <Section header={t("Theme")} footer={t("Kept across launches.")}>
        <SegmentedControl
          segments={[t("System"), t("Light"), t("Dark")]}
          selectedIndex={SCHEMES.indexOf(colorScheme)}
          onChange={(index) => setColorScheme(SCHEMES[index]!)}
        />
      </Section>
      <Section header={t("Chat wallpaper")}>
        <SegmentedControl
          segments={[t("Doodles"), t("Plain")]}
          selectedIndex={WALLPAPERS.indexOf(wallpaper)}
          onChange={(index) => setPreference("wallpaper", WALLPAPERS[index]!)}
        />
      </Section>
      <Section header={t("Font size")} footer={t("The size of the messages in a conversation.")}>
        <SegmentedControl
          segments={[t("Small"), t("Medium"), t("Large")]}
          selectedIndex={FONT_SIZES.indexOf(fontSize)}
          onChange={(index) => setPreference("fontSize", FONT_SIZES[index]!)}
        />
      </Section>
    </>
  );
}

function Privacy() {
  const t = useT();
  const router = useRouter();
  const { appLock, secureScreens, telemetryConsent } = usePreferences();
  return (
    <>
      <Section header={t("Messages")} footer={t("When off, you won't send or see read receipts.")}>
        <Toggle title={t("Read receipts")} name="readReceipts" />
      </Section>
      <Section footer={t("Hides chats in the app switcher and blocks screenshots and screen recording.")}>
        <ListItem
          title={t("Secure screens")}
          trailing={
            <Switch
              value={secureScreens}
              onChange={(next) => {
                setPreference("secureScreens", next);
                // The root's `secure` function reads the setting again.
                void router.invalidate();
              }}
            />
          }
        />
      </Section>
      <Section
        header={t("Usage data")}
        footer={t("Anonymous screen views and performance timings. Nothing leaves the device while this is off.")}
      >
        <ListItem
          title={t("Share usage data")}
          trailing={<Switch value={telemetryConsent} onChange={(next) => setTelemetryConsent(next)} />}
        />
      </Section>
      <Section
        header={t("App lock")}
        footer={t("Asks for Face ID, Touch ID or your fingerprint when you come back after 15 seconds away.")}
      >
        <ListItem
          title={t("Require biometrics")}
          {...(Platform.OS === "ios"
            ? { subtitle: t("Flyck Chat unlocks with Face ID when the app lock is on.") }
            : {})}
          trailing={
            <Switch
              value={appLock}
              onChange={(next) =>
                void setAppLock(next).then((on) => {
                  if (next && !on) {
                    void Alert.show({
                      title: t("Biometrics not set up"),
                      message: t(
                        "Set up Face ID, Touch ID or a fingerprint in the system settings, then turn the app lock on.",
                      ),
                    });
                  }
                })
              }
            />
          }
        />
      </Section>
    </>
  );
}

function Account() {
  const t = useT();
  const state = useAuth();
  const phone = state.status === "signedIn" ? state.user.phone : "";
  return (
    <>
      <Section header={t("Signed in as")}>
        <ListItem title={phone} subtitle={t("Phone number")} />
      </Section>
      <Section footer={t("Your chats stay on this device.")}>
        <Button
          title={t("Sign out")}
          role="destructive"
          className="self-stretch"
          onPress={() =>
            void Alert.show({
              title: t("Sign out?"),
              message: t("You can sign in again with your phone number."),
              actions: [
                { title: t("Cancel"), role: "cancel" },
                { title: t("Sign out"), role: "destructive", onPress: () => void signOut() },
              ],
            })
          }
        />
      </Section>
    </>
  );
}

function Storage() {
  const t = useT();
  const [usage, setUsage] = useState<Awaited<ReturnType<typeof storageUsage>>>();
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let live = true;
    void storageUsage().then((next) => live && setUsage(next));
    return () => {
      live = false;
    };
  }, [version]);
  return (
    <>
      <Section header={t("Storage")} footer={t("Measured from the app's local database.")}>
        <ListItem title={t("Database size")} trailing={usage === undefined ? "…" : formatBytes(usage.bytes)} />
        <ListItem title={t("Messages you sent")} trailing={usage === undefined ? "…" : String(usage.messages)} />
        <ListItem title={t("Photos and videos you sent")} trailing={usage === undefined ? "…" : String(usage.media)} />
      </Section>
      <Section>
        <Button
          title={t("Clear sent messages")}
          role="destructive"
          disabled={usage?.messages === 0}
          className="self-stretch"
          onPress={() =>
            void Alert.show({
              title: t("Clear sent messages?"),
              message: t("They are deleted from this device."),
              actions: [
                { title: t("Cancel"), role: "cancel" },
                {
                  title: t("Clear"),
                  role: "destructive",
                  onPress: () => void clearMessages().then(() => setVersion((value) => value + 1)),
                },
              ],
            })
          }
        />
      </Section>
      <Section header={t("Network")}>
        <Toggle title={t("Use less data for calls")} name="lessData" />
      </Section>
    </>
  );
}

function Language() {
  const t = useT();
  const { locale, setLocale } = useLocale();
  return (
    <Section header={t("App language")} footer={t("The app changes language at once, without a restart.")}>
      {LANGUAGES.map((language) => (
        <ListItem
          key={language.locale}
          title={language.name}
          {...(language.locale === locale ? { trailing: "✓" } : {})}
          accessibilityLabel={language.locale === locale ? `${language.name}, ${t("selected")}` : language.name}
          onPress={() => void setLocale(language.locale)}
        />
      ))}
    </Section>
  );
}

function FeatureFlags() {
  const t = useT();
  const premium = useFlag("premium");
  const stickers = useFlag("stickers");
  const density = useExperiment("chat-list-density");
  const override = (name: string, value: boolean | string) => {
    setPreference("flagOverrides", { ...getPreferences().flagOverrides, [name]: value });
    void refreshFlags();
  };
  const variants = flags["chat-list-density"];
  return (
    <>
      <Section header={t("Flags")} footer={t("Local values for this device, over the defaults in src/flags.ts.")}>
        <ListItem
          title="premium"
          subtitle={t("You › Subscriptions and the Premium sheet")}
          trailing={<Switch value={premium} onChange={(next) => override("premium", next)} />}
        />
        <ListItem
          title="stickers"
          subtitle={t("The sticker button in the composer")}
          trailing={<Switch value={stickers} onChange={(next) => override("stickers", next)} />}
        />
      </Section>
      <Section
        header={t("Experiment: chat-list-density")}
        footer={t("An experiment keeps its variant for the session: a change shows on the next launch.")}
      >
        <SegmentedControl
          segments={[t("Comfortable"), t("Compact")]}
          selectedIndex={Math.max(0, variants.indexOf(getPreferences().flagOverrides["chat-list-density"] as never))}
          onChange={(index) => override("chat-list-density", variants[index]!)}
        />
        <ListItem title={t("Assigned now")} trailing={density ?? t("None")} />
      </Section>
      <Section>
        <Button
          title={t("Reset to defaults")}
          className="self-stretch"
          onPress={() => {
            setPreference("flagOverrides", {});
            void refreshFlags();
          }}
        />
      </Section>
    </>
  );
}

let testPhotos = 0;

/** Shows a photo arriving from a random chat, by the notification file's id. */
function sendTestPhoto(words: PhotoWords) {
  const chats = chatStore.get().filter((chat) => chat.benchmark !== true && !chat.archived);
  const chat = chats[Math.floor(Math.random() * chats.length)];
  if (chat === undefined) return;
  // A group's photo comes from its first member; a direct chat's from its person.
  const member = chat.kind === "group" ? person(chat.members[0] ?? "") : undefined;
  const sender = member === undefined ? { name: chat.title, avatar: chat.avatar } : member;
  void photoNotification(chat, sender, testPhotos++, words)
    .then((data) => notify({ from: "photo-message", data }))
    .catch(() => {});
}

function Notifications() {
  const t = useT();
  return (
    <>
      <Section header={t("Messages")}>
        <Toggle title={t("Show notifications")} name="messageNotifications" />
        <Toggle title={t("Reaction notifications")} name="reactionNotifications" />
      </Section>
      <Section header={t("Groups")}>
        <Toggle title={t("Show notifications")} name="groupNotifications" />
      </Section>
      <Section footer={t("A photo from a chat arrives as a notification. Expand it to see the photo.")}>
        <Button
          title={t("Send a test photo")}
          className="self-stretch"
          onPress={() =>
            void sendTestPhoto({ reply: t("Reply"), placeholder: t("Message"), send: t("Send"), photo: t("Photo") })
          }
        />
      </Section>
    </>
  );
}

function Chats() {
  const t = useT();
  return (
    <Section header={t("Chat settings")}>
      <Toggle title={t("Save to Photos")} name="saveToPhotos" />
      <Toggle
        title={t("Keep chats archived")}
        subtitle={t("Archived chats stay archived when a new message arrives.")}
        name="keepArchived"
      />
    </Section>
  );
}

function Parental() {
  const t = useT();
  return (
    <>
      <Section footer={t("Parental controls are coming in a later version.")}>
        <ListItem title={t("Supervision")} subtitle={t("Not available yet")} dimmed />
      </Section>
      <Section footer={t("Limits who can message and call this account.")}>
        <Toggle title={t("Restrict contacts")} name="restrictContacts" />
      </Section>
    </>
  );
}

function Help() {
  const t = useT();
  return (
    <Section>
      <ListItem
        title={t("Help centre")}
        subtitle={env.NITRO_PUBLIC_SUPPORT_URL}
        icon={{ ios: "safari" }}
        onPress={() =>
          void Linking.openURL(env.NITRO_PUBLIC_SUPPORT_URL).catch(() =>
            toast.error({ title: t("Could not open the link") }),
          )
        }
      />
      <ListItem title={t("App info")} subtitle={t("Flyck Chat, the flyck reference app")} />
    </Section>
  );
}

function Invite() {
  const t = useT();
  return (
    <Section footer={t("Opens the share sheet with an invitation.")}>
      <ListItem
        title={t("Share link")}
        icon={{ ios: "square.and.arrow.up" }}
        onPress={() =>
          void share({
            title: t("Join me on Flyck Chat"),
            message: t("I'm on Flyck Chat. Get it and message me: chatbench://chats"),
          }).catch(() => toast.error({ title: t("Could not share the invitation") }))
        }
      />
    </Section>
  );
}

const PAGES: Record<SettingsPageId, () => ReactNode> = {
  appearance: () => <Appearance />,
  privacy: () => <Privacy />,
  notifications: () => <Notifications />,
  chats: () => <Chats />,
  account: () => <Account />,
  storage: () => <Storage />,
  language: () => <Language />,
  parental: () => <Parental />,
  developer: () => <FeatureFlags />,
  help: () => <Help />,
  invite: () => <Invite />,
};

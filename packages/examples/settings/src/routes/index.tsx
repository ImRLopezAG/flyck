import { createFileRoute } from "nitro-router";
import { useFlag } from "nitro-router/flags";
import { useT } from "nitro-router/i18n";
import { ListItem, Section } from "nitro-router/ui";
import { Page } from "../components/Page";
import { usePreferences } from "../preferences";

export const Route = createFileRoute("/")({
  screen: ({ t }) => ({ title: t("Settings") }),
  component: function Settings() {
    const t = useT();
    const navigate = Route.useNavigate();
    const prefs = usePreferences();
    const experimental = useFlag("experimental-section");
    return (
      <Page>
        <Section header={t("Preferences")}>
          <ListItem
            title={t("Appearance")}
            icon={{ ios: "paintbrush", android: "ic_home" }}
            trailing={prefs.theme}
            onPress={() => void navigate({ to: "/appearance" })}
          />
          <ListItem
            title={t("Language")}
            icon={{ ios: "globe", android: "ic_home" }}
            trailing={prefs.locale === "es" ? "Español" : "English"}
            onPress={() => void navigate({ to: "/language" })}
          />
          <ListItem
            title={t("Notifications")}
            icon={{ ios: "bell", android: "ic_home" }}
            trailing={prefs.toastPosition}
            onPress={() => void navigate({ to: "/notifications" })}
          />
        </Section>
        <Section header={t("Account")}>
          <ListItem
            title={prefs.name}
            subtitle={prefs.email}
            icon={{ ios: "person.crop.circle", android: "ic_home" }}
            onPress={() => void navigate({ to: "/profile" })}
          />
        </Section>
        {experimental ? (
          <Section header={t("Experimental")} footer={t("Shown while the experimental flag is on.")}>
            <ListItem title={t("Reminders")} onPress={() => void navigate({ to: "/reminders" })} />
          </Section>
        ) : null}
      </Page>
    );
  },
});

import { createFileRoute } from "nitro-router";
import { useLocale, useT } from "nitro-router/i18n";
import { ListItem, Section } from "nitro-router/ui";
import { Page } from "../components/Page";
import { savePreferences } from "../preferences";

const LANGUAGES = [
  { locale: "en", name: "English" },
  { locale: "es", name: "Español" },
] as const;

export const Route = createFileRoute("/language")({
  screen: ({ t }) => ({ title: t("Language") }),
  component: function Language() {
    const t = useT();
    const { locale } = useLocale();
    return (
      <Page>
        <Section header={t("Language")} footer={t("The app changes language at once, without a restart.")}>
          {LANGUAGES.map((language) => (
            <ListItem
              key={language.locale}
              title={language.name}
              trailing={language.locale === locale ? "✓" : undefined}
              onPress={() => void savePreferences({ locale: language.locale })}
            />
          ))}
        </Section>
      </Page>
    );
  },
});

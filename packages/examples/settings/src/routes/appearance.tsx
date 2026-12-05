import { createFileRoute, useTheme, type ColorSchemePreference } from "nitro-router";
import { useT } from "nitro-router/i18n";
import { ListItem, SegmentedControl, Section } from "nitro-router/ui";
import { Page } from "../components/Page";
import { TailwindPreview } from "../components/Preview";
import { savePreferences, usePreferences } from "../preferences";

export const CHOICES: ColorSchemePreference[] = ["system", "light", "dark"];

/** The colour scheme choice; picking one applies at once and is saved. */
export function SchemeControl() {
  const prefs = usePreferences();
  return (
    <SegmentedControl
      segments={CHOICES}
      selectedIndex={CHOICES.indexOf(prefs.theme)}
      onChange={(index) => void savePreferences({ theme: CHOICES[index]! })}
    />
  );
}

// The Tailwind version of the appearance screen.
export const Route = createFileRoute("/appearance")({
  screen: ({ t }) => ({ title: t("Appearance") }),
  component: function Appearance() {
    const t = useT();
    const { colorScheme } = useTheme();
    const navigate = Route.useNavigate();
    return (
      <Page>
        <Section header={t("Colour scheme")} footer={`${t("Showing")}: ${colorScheme}`}>
          <SchemeControl />
        </Section>
        <TailwindPreview title={t("Tailwind card")} accent={t("Primary")} />
        <Section>
          <ListItem title={t("See the StyleX version")} onPress={() => void navigate({ to: "/appearance-stylex" })} />
        </Section>
      </Page>
    );
  },
});

import { Platform } from "nitro-ui-core";
import { createFileRoute, useTheme, type ColorSchemePreference } from "nitro-router";
import { useT } from "nitro-router/i18n";
import { ListItem, SegmentedControl, Section } from "nitro-router/ui";
import { Page } from "../components/Page";
import { useValueLabels } from "../labels";
import { TailwindPreview } from "../components/Preview";
import { savePreferences, usePreferences } from "../preferences";

export const CHOICES: ColorSchemePreference[] = ["system", "light", "dark"];

/** Material's segmented buttons carry their own outline, so only iOS sets the control in a card. */
export const schemeCard = Platform.OS === "android" ? { background: "transparent" } : undefined;

/** The colour scheme choice; picking one applies at once and is saved. */
export function SchemeControl() {
  const prefs = usePreferences();
  const labels = useValueLabels();
  return (
    <SegmentedControl
      segments={CHOICES.map((choice) => labels[choice]!)}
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
    const labels = useValueLabels();
    const navigate = Route.useNavigate();
    return (
      <Page>
        <Section
          header={t("Colour scheme")}
          footer={`${t("Showing")}: ${labels[colorScheme] ?? colorScheme}`}
          style={schemeCard}
        >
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

import { createFileRoute, useTheme } from "nitro-router";
import { useT } from "nitro-router/i18n";
import { Section } from "nitro-router/ui";
import { Page } from "../components/Page";
import { useValueLabels } from "../labels";
import { StyleXPreview } from "../components/Preview";
import { SchemeControl, schemeCard } from "./appearance";

// The StyleX version of the appearance screen: the same layout with the card written in StyleX.
export const Route = createFileRoute("/appearance-stylex")({
  screen: ({ t }) => ({ title: t("Appearance (StyleX)") }),
  component: function AppearanceStyleX() {
    const t = useT();
    const { colorScheme } = useTheme();
    const labels = useValueLabels();
    return (
      <Page>
        <Section
          header={t("Colour scheme")}
          footer={`${t("Showing")}: ${labels[colorScheme] ?? colorScheme}`}
          style={schemeCard}
        >
          <SchemeControl />
        </Section>
        <StyleXPreview title={t("StyleX card")} accent={t("Primary")} />
      </Page>
    );
  },
});

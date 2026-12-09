import { useT } from "@flyck/i18n";
import { createFileRoute } from "flyck";
import { Form, ListItem, Section } from "@flyck/ui";
import { ScrollView, ScrollViewContent } from "nitro-ui-renderer";
import { signedIn } from "../app/guard";

// The Premium sheet, opened from You → Subscriptions.
export const Route = createFileRoute("/premium")({
  middleware: [signedIn],
  // Off, the sheet is not found, deep links included.
  flag: "premium",
  presentation: "sheet",
  sheet: { detents: ["medium", "large"], grabber: true },
  screen: ({ t }) => ({ title: t("Premium") }),
  component: function Premium() {
    const t = useT();
    return (
      <ScrollView>
        <ScrollViewContent>
          <Form>
            <Section header={t("Flyck Chat Premium")} footer={t("Billed monthly. Cancel any time.")}>
              <ListItem title={t("Custom chat themes")} icon={{ ios: "paintpalette" }} />
              <ListItem title={t("Larger uploads")} icon={{ ios: "icloud.and.arrow.up" }} />
              <ListItem title={t("More chat lists")} icon={{ ios: "list.bullet" }} />
            </Section>
          </Form>
        </ScrollViewContent>
      </ScrollView>
    );
  },
});

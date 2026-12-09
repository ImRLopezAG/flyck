import { createFileRoute, useTheme, type ColorSchemePreference } from "flyck";
import { Form, ListItem, Section, SegmentedControl } from "@flyck/ui";
import { ScrollView, ScrollViewContent } from "nitro-ui-renderer";

const SCHEMES: ColorSchemePreference[] = ["system", "light", "dark"];

export const Route = createFileRoute("/_tabs/settings/")({
  screen: { title: "Settings" },
  component: function Settings() {
    const { colorScheme, setColorScheme } = useTheme();
    return (
      <ScrollView>
        <ScrollViewContent>
          <Form>
            <Section header="Appearance">
              <SegmentedControl
                segments={["System", "Light", "Dark"]}
                selectedIndex={SCHEMES.indexOf(colorScheme)}
                onChange={(index) => setColorScheme(SCHEMES[index]!)}
              />
            </Section>
            <Section header="About">
              <ListItem title="ChatBench" subtitle="The flyck reference chat app" />
            </Section>
          </Form>
        </ScrollViewContent>
      </ScrollView>
    );
  },
});

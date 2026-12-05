import { createFileRoute, useRouter, useTheme, type ColorSchemePreference } from "nitro-router";
import { Button, Form, ListItem, Section, SegmentedControl } from "nitro-router/ui";
import { ScrollView, ScrollViewContent } from "nitro-ui-renderer";
import { session } from "../../../../auth";

const SCHEMES: ColorSchemePreference[] = ["system", "light", "dark"];

export const Route = createFileRoute("/_authed/_tabs/settings/")({
  // The header follows the theme: option functions re-run when the colour scheme changes.
  screen: ({ theme }) => ({ title: "Settings", headerTintColor: theme.colors.primary }),
  component: function Settings() {
    const name = session.user?.name ?? "";
    const router = useRouter();
    const { colorScheme, setColorScheme } = useTheme();
    return (
      <ScrollView>
        <ScrollViewContent>
          <Form>
            <Section header="Account">
              <ListItem title={name} subtitle="Signed in" />
            </Section>
            <Section header="Appearance" footer="Your choice is kept across launches.">
              <SegmentedControl
                segments={["System", "Light", "Dark"]}
                selectedIndex={SCHEMES.indexOf(colorScheme)}
                onChange={(index) => setColorScheme(SCHEMES[index]!)}
              />
            </Section>
            <Button
              title="Sign out"
              role="destructive"
              onPress={() => {
                session.user = null;
                // Middleware runs again and resets the app to the login screen.
                void router.invalidate();
              }}
            />
          </Form>
        </ScrollViewContent>
      </ScrollView>
    );
  },
});

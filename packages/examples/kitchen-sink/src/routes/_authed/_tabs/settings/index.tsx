import { createFileRoute, useRouter, useTheme, type ColorSchemePreference } from "nitro-router";
import { Button, Form, ListItem, Section, SegmentedControl, Switch } from "nitro-router/ui";
import { Platform } from "nitro-ui-core";
import { useState } from "react";
import { ScrollView, ScrollViewContent } from "nitro-ui-renderer";
import { session } from "../../../../auth";
import { tabBar } from "../../../../tabBar";

const LABELS = ["labeled", "auto", "selected", "unlabeled"] as const;

const SCHEMES: ColorSchemePreference[] = ["system", "light", "dark"];

export const Route = createFileRoute("/_authed/_tabs/settings/")({
  // The header follows the theme: option functions re-run when the colour scheme changes.
  screen: ({ theme }) => ({ title: "Settings", headerTintColor: theme.colors.primary }),
  component: function Settings() {
    const name = session.user?.name ?? "";
    const router = useRouter();
    const { colorScheme, setColorScheme } = useTheme();
    const [labels, setLabels] = useState(tabBar.labels);
    const [showLibrary, setShowLibrary] = useState(tabBar.showLibrary);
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
            <Section header="Tab bar" footer="Library stays reachable by link while it is hidden.">
              <ListItem
                title="Show the Library tab"
                trailing={
                  <Switch
                    value={showLibrary}
                    onChange={(value) => {
                      tabBar.showLibrary = value;
                      setShowLibrary(value);
                      void router.invalidate();
                    }}
                  />
                }
              />
            </Section>
            {Platform.OS === "android" ? (
              <Section header="Tab labels">
                <SegmentedControl
                  segments={["All", "Auto", "One", "None"]}
                  selectedIndex={LABELS.indexOf(labels)}
                  onChange={(index) => {
                    tabBar.labels = LABELS[index]!;
                    setLabels(LABELS[index]!);
                    void router.invalidate();
                  }}
                />
              </Section>
            ) : null}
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

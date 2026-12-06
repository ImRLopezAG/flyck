import { createFileRoute, useRouter } from "nitro-router";
import { Form, ListItem, Section, SegmentedControl, Switch } from "nitro-router/ui";
import { Platform } from "nitro-ui-core";
import { ScrollView, ScrollViewContent } from "nitro-ui-renderer";
import { useState } from "react";
import { tabLab } from "../../../tabLab";

const LABELS = ["labeled", "auto", "selected", "unlabeled"] as const;
const MINIMIZE = ["automatic", "never", "onScrollDown", "onScrollUp"] as const;
const BADGES = ["count", "dot", "none"] as const;

// The tab bar variants: Android's label modes, iOS 26's minimise behaviour, a dot badge on Inbox,
// and the hidden Lab tab, which can also be the search tab.
export const Route = createFileRoute("/_tabs/a/tab-variants")({
  screen: { title: "Tab variants" },
  component: function TabVariants() {
    const router = useRouter();
    const [, render] = useState(0);
    const set = (change: Partial<typeof tabLab>) => {
      Object.assign(tabLab, change);
      render((count) => count + 1);
      void router.invalidate();
    };
    return (
      <ScrollView>
        <ScrollViewContent>
          <Form>
            {Platform.OS === "android" ? (
              <Section header="Labels" footer="Which items show their label.">
                <SegmentedControl
                  segments={["All", "Auto", "One", "None"]}
                  selectedIndex={LABELS.indexOf(tabLab.labels)}
                  onChange={(index) => set({ labels: LABELS[index]! })}
                />
              </Section>
            ) : (
              <Section header="Minimise" footer="iOS 26: when the bar shrinks as a list scrolls.">
                <SegmentedControl
                  segments={["Auto", "Never", "Down", "Up"]}
                  selectedIndex={MINIMIZE.indexOf(tabLab.minimize)}
                  onChange={(index) => set({ minimize: MINIMIZE[index]! })}
                />
              </Section>
            )}
            <Section header="Inbox badge">
              <SegmentedControl
                segments={["3", "Dot", "None"]}
                selectedIndex={BADGES.indexOf(tabLab.badge)}
                onChange={(index) => set({ badge: BADGES[index]! })}
              />
            </Section>
            <Section header="Lab tab" footer="Lab can be the search tab once it shows in the bar.">
              <ListItem
                title="Show the Lab tab"
                trailing={
                  <Switch
                    value={tabLab.showLab}
                    onChange={(showLab) => set(showLab ? { showLab } : { showLab, search: false })}
                  />
                }
              />
              <ListItem
                title="Lab is the search tab"
                trailing={
                  <Switch value={tabLab.search} disabled={!tabLab.showLab} onChange={(search) => set({ search })} />
                }
              />
            </Section>
          </Form>
        </ScrollViewContent>
      </ScrollView>
    );
  },
});

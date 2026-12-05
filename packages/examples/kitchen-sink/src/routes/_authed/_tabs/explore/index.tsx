import { createFileRoute, useNavigate } from "nitro-router";
import { Form, ListItem, Section } from "nitro-router/ui";
import { ScrollView, ScrollViewContent } from "nitro-ui-renderer";

// A catalogue of the router's UI surface; each row opens a screen that shows one feature.
export const Route = createFileRoute("/_authed/_tabs/explore/")({
  screen: { title: "Explore" },
  component: function Explore() {
    const navigate = useNavigate();
    return (
      <ScrollView>
        <ScrollViewContent>
          <Form>
            <Section header="Navigation">
              <ListItem
                title="Sheet with detents"
                subtitle="Medium and large, with a grabber"
                onPress={() => void navigate({ to: "/explore/sheet" })}
              />
              <ListItem
                title="Header search"
                subtitle="A native search bar bound to ?q="
                onPress={() => void navigate({ to: "/explore/search", search: { q: undefined, in: undefined } })}
              />
              <ListItem
                title="Header and toolbar items"
                subtitle="Native bar buttons and menus"
                onPress={() => void navigate({ to: "/explore/bar-items" })}
              />
              <ListItem
                title="iOS-only screen"
                subtitle="Not found on Android"
                onPress={() => void navigate({ to: "/ios-only" })}
              />
            </Section>
            <Section header="Native UI">
              <ListItem title="Controls" onPress={() => void navigate({ to: "/explore/controls" })} />
              <ListItem title="Dialogs" onPress={() => void navigate({ to: "/explore/dialogs" })} />
              <ListItem title="Toasts" onPress={() => void navigate({ to: "/explore/toasts" })} />
            </Section>
          </Form>
        </ScrollViewContent>
      </ScrollView>
    );
  },
});

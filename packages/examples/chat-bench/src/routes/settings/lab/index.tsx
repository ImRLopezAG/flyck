import { createFileRoute, useRouter } from "flyck";
import { Form, ListItem, Section } from "@flyck/ui";
import { ScrollView, ScrollViewContent } from "nitro-ui-renderer";

// Settings › Developer › Lab: the framework lab, for developers. The chat app itself does not use
// these screens; the harness suite in __tests__/lab checks the framework's features (tabs, stacks,
// sheets, slots, forms, auth adapters, telemetry, intl, notifications, permissions and more)
// against route trees it builds itself. The one route here is a platform-only route, which only
// a file route can be: on Android it is not found.
export const Route = createFileRoute("/settings/lab/")({
  screen: { title: "Lab" },
  component: function Lab() {
    const router = useRouter();
    return (
      <ScrollView>
        <ScrollViewContent>
          <Form>
            <Section header="Platform routes" footer="lab/ios-only.ios.tsx: a screen on iOS, not found on Android.">
              <ListItem
                title="iOS-only route"
                disclosure
                onPress={() => void router.navigate({ to: "/settings/lab/ios-only" })}
              />
            </Section>
          </Form>
        </ScrollViewContent>
      </ScrollView>
    );
  },
});

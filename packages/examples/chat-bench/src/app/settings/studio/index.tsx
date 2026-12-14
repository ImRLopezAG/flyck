import { createFileRoute, useRouter } from "flyck";
import { Form, ListItem, Section } from "@flyck/ui";
import { ScrollView, ScrollViewContent } from "nitro-ui-renderer";

// Chat Bench owns the app's tab layout. Studio shares the existing Settings stack.
export const Route = createFileRoute("/settings/studio/")({
  screen: { title: "Native Studio" },
  component: function Studio() {
    const router = useRouter();
    return (
      <ScrollView>
        <ScrollViewContent>
          <Form>
            <Section>
              <ListItem title="Form" disclosure onPress={() => void router.navigate({ to: "/settings/studio/form" })} />
              <ListItem
                title="Assistant"
                disclosure
                onPress={() => void router.navigate({ to: "/settings/studio/assistant" })}
              />
              <ListItem
                title="Library"
                disclosure
                onPress={() => void router.navigate({ to: "/settings/studio/library" })}
              />
            </Section>
          </Form>
        </ScrollViewContent>
      </ScrollView>
    );
  },
});

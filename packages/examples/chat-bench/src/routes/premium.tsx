import { createFileRoute } from "flyck";
import { Form, ListItem, Section } from "@flyck/ui";
import { ScrollView, ScrollViewContent } from "nitro-ui-renderer";
import { signedIn } from "../app/guard";

// The Premium sheet, opened from You → Subscriptions.
export const Route = createFileRoute("/premium")({
  middleware: [signedIn],
  presentation: "sheet",
  sheet: { detents: ["medium", "large"], grabber: true },
  screen: { title: "Premium" },
  component: function Premium() {
    return (
      <ScrollView>
        <ScrollViewContent>
          <Form>
            <Section header="Flyck Chat Premium" footer="Billed monthly. Cancel any time.">
              <ListItem title="Custom chat themes" icon={{ ios: "paintpalette" }} />
              <ListItem title="Larger uploads" icon={{ ios: "icloud.and.arrow.up" }} />
              <ListItem title="More chat lists" icon={{ ios: "list.bullet" }} />
            </Section>
          </Form>
        </ScrollViewContent>
      </ScrollView>
    );
  },
});

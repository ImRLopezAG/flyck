import { createFileRoute, useNavigate } from "nitro-router";
import { Form, ListItem, Section } from "nitro-router/ui";
import { ScrollView, ScrollViewContent } from "nitro-ui-renderer";

const ROWS = Array.from({ length: 50 }, (_, index) => index + 1);

// A long list to minimise the bar and to scroll back up from by tapping Lab again.
export const Route = createFileRoute("/_tabs/c/")({
  screen: { title: "Lab", headerLargeTitle: true },
  component: function LabTab() {
    const navigate = useNavigate();
    return (
      <ScrollView>
        <ScrollViewContent>
          <Form>
            <Section header="Rows">
              {ROWS.map((row) => (
                <ListItem
                  key={row}
                  title={`Row ${row}`}
                  onPress={() => void navigate({ to: "/c/$row", params: { row: String(row) } })}
                />
              ))}
            </Section>
          </Form>
        </ScrollViewContent>
      </ScrollView>
    );
  },
});

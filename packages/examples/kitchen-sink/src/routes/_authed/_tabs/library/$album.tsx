import { createFileRoute } from "nitro-router";
import { Form, ListItem, Section } from "nitro-router/ui";
import { ScrollView, ScrollViewContent } from "nitro-ui-renderer";

// One level into Library's stack: tapping the Library tab again pops back to the list.
export const Route = createFileRoute("/_authed/_tabs/library/$album")({
  screen: ({ params }) => ({ title: `Album ${params.album}` }),
  component: function Album() {
    const { album } = Route.useParams();
    return (
      <ScrollView>
        <ScrollViewContent>
          <Form>
            <Section header={`Album ${album}`}>
              {Array.from({ length: 8 }, (_, index) => (
                <ListItem key={index} title={`Track ${index + 1}`} />
              ))}
            </Section>
          </Form>
        </ScrollViewContent>
      </ScrollView>
    );
  },
});

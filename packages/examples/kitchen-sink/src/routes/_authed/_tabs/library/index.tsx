import { createFileRoute, useNavigate } from "nitro-router";
import { Form, ListItem, Section } from "nitro-router/ui";
import { ScrollView, ScrollViewContent } from "nitro-ui-renderer";

const ALBUMS = Array.from({ length: 60 }, (_, index) => `Album ${index + 1}`);

// A long list: scroll it to minimise the iOS 26 tab bar, and tap Library again to scroll back up.
export const Route = createFileRoute("/_authed/_tabs/library/")({
  screen: { title: "Library", headerLargeTitle: true },
  component: function Library() {
    const navigate = useNavigate();
    return (
      <ScrollView>
        <ScrollViewContent>
          <Form>
            <Section header="Albums">
              {ALBUMS.map((album, index) => (
                <ListItem
                  key={album}
                  title={album}
                  subtitle={`${(index % 12) + 3} tracks`}
                  onPress={() => void navigate({ to: "/library/$album", params: { album: String(index + 1) } })}
                />
              ))}
            </Section>
          </Form>
        </ScrollViewContent>
      </ScrollView>
    );
  },
});

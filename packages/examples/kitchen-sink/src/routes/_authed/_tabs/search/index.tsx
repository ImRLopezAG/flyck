import { createFileRoute } from "nitro-router";
import { Form, ListItem, Section } from "nitro-router/ui";
import { ScrollView, ScrollViewContent } from "nitro-ui-renderer";

const PLACES = ["Amsterdam", "Berlin", "Copenhagen", "Dublin", "Edinburgh", "Florence", "Geneva", "Helsinki", "Lisbon"];

// The header search field. On iOS 26 the search tab moves it into the tab bar.
export const Route = createFileRoute("/_authed/_tabs/search/")({
  validateSearch: (search: Record<string, unknown>) => ({
    q: typeof search.q === "string" ? search.q : undefined,
  }),
  screen: { title: "Search", headerSearch: { param: "q", placeholder: "Cities" } },
  component: function SearchTab() {
    const { q } = Route.useSearch();
    const query = (q ?? "").toLowerCase();
    const matches = PLACES.filter((place) => place.toLowerCase().includes(query));
    return (
      <ScrollView>
        <ScrollViewContent>
          <Form>
            <Section header={query === "" ? "Suggested" : `${matches.length} results`}>
              {matches.map((place) => (
                <ListItem key={place} title={place} />
              ))}
            </Section>
          </Form>
        </ScrollViewContent>
      </ScrollView>
    );
  },
});

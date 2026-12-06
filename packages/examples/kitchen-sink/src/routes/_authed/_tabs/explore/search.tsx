import { createFileRoute } from "nitro-router";
import { Form, ListItem, Section } from "nitro-router/ui";
import { ScrollView, ScrollViewContent } from "nitro-ui-renderer";

const FRUIT = ["Apple", "Apricot", "Banana", "Blueberry", "Cherry", "Grape", "Lemon", "Mango", "Peach", "Pear", "Plum"];

// The header search bar writes `?q=` and the scope `?in=`, so the query survives a deep link:
// `kitchensink://explore/search?q=ap` opens with it filled in.
export const Route = createFileRoute("/_authed/_tabs/explore/search")({
  validateSearch: (search: Record<string, unknown>) => ({
    q: typeof search.q === "string" ? search.q : undefined,
    in: search.in === "end" ? ("end" as const) : undefined,
  }),
  screen: {
    title: "Search",
    headerSearch: {
      param: "q",
      placeholder: "Search fruit",
      scopes: {
        param: "in",
        items: [
          { value: "start", title: "Starts with" },
          { value: "end", title: "Ends with" },
        ],
      },
    },
  },
  component: function Search() {
    const { q, in: scope } = Route.useSearch();
    const query = (q ?? "").toLowerCase();
    const matches = FRUIT.filter((name) =>
      scope === "end" ? name.toLowerCase().endsWith(query) : name.toLowerCase().startsWith(query),
    );
    return (
      <ScrollView>
        <ScrollViewContent>
          <Form>
            <Section header={`${matches.length} results`}>
              {matches.map((name) => (
                <ListItem key={name} title={name} />
              ))}
            </Section>
          </Form>
        </ScrollViewContent>
      </ScrollView>
    );
  },
});

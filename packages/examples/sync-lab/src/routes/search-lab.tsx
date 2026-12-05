import { createFileRoute, useRouter } from "nitro-router";
import { ScrollView, ScrollViewContent, View } from "nitro-ui-renderer";
import { Text } from "../components/Text";
import { Button } from "../components/Button";

const GROCERIES = [
  { title: "Milk", body: "Oat milk for the week" },
  { title: "Eggs", body: "A dozen, free range" },
  { title: "Bread", body: "Sourdough loaf, no milk" },
  { title: "Apples", body: "Six green apples" },
  { title: "Butter", body: "Salted butter" },
  ...Array.from({ length: 30 }, (_, index) => ({ title: `Item ${index + 1}`, body: `Filler row ${index + 1}` })),
];

// The header search bar bound to `?q=` and its scope to `?in=`: `myapp://search-lab?q=milk` opens
// with the query filled in, and the filters sheet opens at a detent from `?detent=`.
export const Route = createFileRoute("/search-lab")({
  validateSearch: (search: Record<string, unknown>) => ({
    q: typeof search.q === "string" ? search.q : undefined,
    in: search.in === "body" ? ("body" as const) : search.in === "title" ? ("title" as const) : undefined,
  }),
  screen: {
    title: "Search lab",
    headerSearch: {
      param: "q",
      placeholder: ({ t }) => t("Search groceries"),
      hideWhenScrolling: true,
      scopes: {
        param: "in",
        items: [
          { value: "title", title: "Title" },
          { value: "body", title: "Body" },
        ],
      },
    },
  },
  component: function SearchLab() {
    const { q, in: scope } = Route.useSearch();
    const router = useRouter();
    const query = (q ?? "").toLowerCase();
    const rows = GROCERIES.filter((item) => (scope === "body" ? item.body : item.title).toLowerCase().includes(query));
    return (
      <ScrollView>
        <ScrollViewContent>
          <View layout={{ padding: 16 }}>
            <Text>{`query "${q ?? ""}" in ${scope ?? "title"} · ${rows.length} results`}</Text>
            <Button
              label="Filters"
              onPress={() => void router.navigate({ to: "/search-filters", search: { detent: undefined } })}
            />
            <Button label="Locked sheet" onPress={() => void router.navigate({ to: "/locked-sheet" })} />
            {rows.map((item) => (
              <Text key={item.title}>{`${item.title} — ${item.body}`}</Text>
            ))}
          </View>
        </ScrollViewContent>
      </ScrollView>
    );
  },
});

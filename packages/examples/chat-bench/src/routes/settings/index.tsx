import { createFileRoute, useRouter } from "flyck";
import { Form, ListItem, Section } from "@flyck/ui";
import { ScrollView, ScrollViewContent } from "nitro-ui-renderer";
import { SETTINGS_PAGES, type SettingsPage } from "../../app/settingsPages";

// The settings home: a native search field in the bar filters the rows (`?q=`), and each row
// pushes its page inside the modal.
export const Route = createFileRoute("/settings/")({
  validateSearch: (search: Record<string, unknown>): { q?: string } =>
    typeof search.q === "string" && search.q !== "" ? { q: search.q } : {},
  screen: {
    title: "Settings",
    headerLeftItems: [
      { title: "Close", ios: { icon: "xmark", systemItem: "close" }, android: { icon: "ic_close" }, to: "/you" },
    ],
    headerSearch: { param: "q", placeholder: "Search", hideWhenScrolling: false },
  },
  component: function Settings() {
    const { q = "" } = Route.useSearch();
    const router = useRouter();
    const match = (page: SettingsPage) => q === "" || page.title.toLowerCase().includes(q.toLowerCase());
    const groups = [
      SETTINGS_PAGES.filter((page) => page.group === 0),
      SETTINGS_PAGES.filter((page) => page.group === 1),
    ];
    return (
      <ScrollView>
        <ScrollViewContent>
          <Form>
            {groups.map((pages, index) => {
              const shown = pages.filter(match);
              if (shown.length === 0) return null;
              return (
                <Section key={index}>
                  {shown.map((page) => (
                    <ListItem
                      key={page.id}
                      title={page.title}
                      icon={page.icon}
                      disclosure
                      onPress={() => void router.navigate({ to: "/settings/$page", params: { page: page.id } })}
                    />
                  ))}
                </Section>
              );
            })}
          </Form>
        </ScrollViewContent>
      </ScrollView>
    );
  },
});

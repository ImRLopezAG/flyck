import { useT } from "@flyck/i18n";
import { createFileRoute, useRouter } from "flyck";
import { Form, ListItem, Section } from "@flyck/ui";
import { ScrollView, ScrollViewContent } from "nitro-ui-renderer";
import { SETTINGS_PAGES, useSettingsTitles, type SettingsPage } from "./modules/helpers/settings-pages";

// The settings home: a native search field in the bar filters the rows (`?q=`), and each row
// pushes its page inside the modal.
export const Route = createFileRoute("/settings/")({
  validateSearch: (search: Record<string, unknown>): { q?: string } =>
    typeof search.q === "string" && search.q !== "" ? { q: search.q } : {},
  screen: ({ t }) => ({
    title: t("Settings"),
    headerLeftItems: [
      { title: t("Close"), ios: { icon: "xmark", systemItem: "close" }, android: { icon: "ic_close" }, to: "/you" },
    ],
    headerSearch: { param: "q", placeholder: t("Search"), hideWhenScrolling: false },
  }),
  component: function Settings() {
    const { q = "" } = Route.useSearch();
    const router = useRouter();
    const t = useT();
    const titles = useSettingsTitles();
    const match = (page: SettingsPage) => q === "" || titles[page.id].toLowerCase().includes(q.toLowerCase());
    const groups = [0, 1, 2].map((group) => SETTINGS_PAGES.filter((page) => page.group === group));
    return (
      <ScrollView>
        <ScrollViewContent>
          <Form>
            {groups.map((pages, index) => {
              const shown = pages.filter(match);
              if (shown.length === 0) return null;
              return (
                <Section key={index} {...(index === 1 ? { header: t("Developer") } : {})}>
                  {shown.map((page) => (
                    <ListItem
                      key={page.id}
                      title={titles[page.id]}
                      icon={page.icon}
                      disclosure
                      onPress={() => void router.navigate({ to: "/settings/$page", params: { page: page.id } })}
                    />
                  ))}
                  {index === 1 && q === "" ? (
                    <ListItem
                      title="Native Studio"
                      icon={{ ios: "square.grid.2x2" }}
                      disclosure
                      onPress={() => void router.navigate({ to: "/settings/studio/form" })}
                    />
                  ) : null}
                  {index === 1 && q === "" ? (
                    <ListItem
                      title="Lab"
                      icon={{ ios: "flask" }}
                      disclosure
                      onPress={() => void router.navigate({ to: "/settings/lab" })}
                    />
                  ) : null}
                </Section>
              );
            })}
          </Form>
        </ScrollViewContent>
      </ScrollView>
    );
  },
});

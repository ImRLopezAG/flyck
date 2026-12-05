import { createFileRoute, useNavigate } from "nitro-router";
import { ListItem, ScrollView, Section } from "nitro-router/ui";
import { ScrollViewContent } from "nitro-ui-renderer";
import { Text } from "../../../Text";
import { fetchChats } from "../../../api";
import { ConnectionBanner, Screen } from "../../../components";

// The chat list, filtered by the header search bar. `?q=` holds the query, so
// `chat://chats?q=plans` opens with it filled in. Offline it keeps showing the last list.
export const Route = createFileRoute("/_authed/chats/")({
  validateSearch: (search: Record<string, unknown>) => ({
    q: typeof search.q === "string" && search.q !== "" ? search.q : undefined,
  }),
  loaderDeps: ({ search }) => ({ q: search.q }),
  loader: () => fetchChats(),
  offline: "cache",
  screen: {
    title: "Chats",
    headerSearch: { param: "q", placeholder: "Search chats", hideWhenScrolling: false },
  },
  component: function Chats() {
    const chats = Route.useLoaderData();
    const { q } = Route.useSearch();
    const navigate = useNavigate();
    const query = (q ?? "").toLowerCase();
    const shown = chats.filter(
      (chat) => chat.title.toLowerCase().includes(query) || (chat.last?.text ?? "").toLowerCase().includes(query),
    );
    return (
      <ScrollView>
        <ScrollViewContent>
          <Screen scrolls>
            <ConnectionBanner />
            {shown.length === 0 ? <Text>{`No chats match "${q ?? ""}".`}</Text> : null}
            <Section>
              {shown.map((chat) => (
                <ListItem
                  key={chat.id}
                  title={chat.title}
                  subtitle={chat.last === undefined ? "No messages yet" : `${chat.last.from}: ${chat.last.text}`}
                  onPress={() => void navigate({ to: "/chats/$id", params: { id: chat.id } })}
                />
              ))}
            </Section>
          </Screen>
        </ScrollViewContent>
      </ScrollView>
    );
  },
});

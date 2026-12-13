import { useT } from "@flyck/i18n";
import { createFileRoute, notFound } from "flyck";
import { Icon } from "@flyck/ui";
import { View } from "nitro-ui-renderer";
import { Secondary, Title } from "../../../components/ui";

/** The pages You's rows open; each is a placeholder in this example. */
export const YOU_PAGES = [
  "live-location",
  "linked-devices",
  "starred",
  "events",
  "lists",
  "broadcasts",
  "whats-new",
] as const;
export type YouPage = (typeof YOU_PAGES)[number];

const isPage = (page: string): page is YouPage => (YOU_PAGES as readonly string[]).includes(page);

// One of You's rows: its title, a glyph and a line about what will live here.
export const Route = createFileRoute("/_tabs/you/page/$page")({
  beforeLoad: ({ params }) => {
    if (!isPage(params.page)) throw notFound();
  },
  screen: ({ params, t }) => {
    const titles: Record<YouPage, string> = {
      "live-location": t("Live location"),
      "linked-devices": t("Linked devices"),
      starred: t("Starred"),
      events: t("Events"),
      lists: t("Lists"),
      broadcasts: t("Broadcasts"),
      "whats-new": t("What's new"),
    };
    return { title: isPage(params.page) ? titles[params.page] : "" };
  },
  component: function YouPlaceholder() {
    const t = useT();
    const page = Route.useParams().page as YouPage;
    const spec: Record<YouPage, { icon: { ios: string; android: string }; text: string }> = {
      "live-location": {
        icon: { ios: "location.circle", android: "ic_location_on" },
        text: t("You aren't sharing your live location in any chat."),
      },
      "linked-devices": {
        icon: { ios: "laptopcomputer.and.iphone", android: "ic_devices" },
        text: t("This phone is your only linked device."),
      },
      starred: { icon: { ios: "star", android: "star" }, text: t("Tap and hold a message to star it.") },
      events: { icon: { ios: "calendar", android: "ic_event" }, text: t("Events you create or join show here.") },
      lists: { icon: { ios: "list.bullet", android: "ic_list" }, text: t("Group chats and people into lists.") },
      broadcasts: {
        icon: { ios: "megaphone", android: "notifications" },
        text: t("Send one message to many people at once."),
      },
      "whats-new": {
        icon: { ios: "sparkles", android: "ic_open_in_new" },
        text: t("The latest features in Flyck Chat."),
      },
    };
    const entry = spec[page];
    return (
      <View layout={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 12, padding: 32 }}>
        <Icon icon={entry.icon} size={48} />
        <Title size={20}>{t("Coming soon")}</Title>
        <Secondary lines={3}>{entry.text}</Secondary>
      </View>
    );
  },
});

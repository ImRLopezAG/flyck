import { useT } from "@flyck/i18n";
import { createFileRoute, Link, useRouter } from "flyck";
import { Platform } from "nitro-ui-core";
import { Form, IconButton, ListItem, Section } from "@flyck/ui";
import { ScrollView, ScrollViewContent, View } from "nitro-ui-renderer";
import { CALLS, FAVORITE_CONTACTS, person } from "../../../lib/directory";
import { useListTime } from "../../modules/hooks/time";
import { Avatar, icon, MISSED, Secondary, SmallIcon } from "../../../components/ui";

// Calls: quick actions and favourites in a row, then the recent calls as native grouped rows.
export const Route = createFileRoute("/_tabs/calls/")({
  screen: ({ t }) => ({
    title: t("Calls"),
    headerLargeTitle: true,
    headerLeftItems: [
      {
        title: t("More"),
        ios: { icon: "ellipsis" },
        android: { icon: "ic_more_vert" },
        menu: [{ title: t("Clear call log"), icon: { ios: "trash" }, destructive: true, onPress: () => {} }],
      },
    ],
    headerRightItems: [{ title: t("New call"), ios: { icon: "plus" }, android: { icon: "ic_add" }, to: "/calls/new" }],
  }),
  component: function Calls() {
    const router = useRouter();
    const t = useT();
    const listTime = useListTime();
    const direction = { incoming: t("Incoming"), outgoing: t("Outgoing"), missed: t("Missed") };
    return (
      <ScrollView>
        <ScrollViewContent>
          <View className="flex-row gap-2.5 px-4 py-2">
            <QuickAction title={t("Call")} symbol="phone" to="/calls/new" />
            <QuickAction title={t("Schedule")} symbol="calendar" to="/calls/schedule" />
            <QuickAction title={t("Keypad")} symbol="circle.grid.3x3" to="/calls/keypad" />
            {FAVORITE_CONTACTS.slice(0, 2).map((id) => {
              const entry = person(id)!;
              return (
                <Link key={id} to="/chats/$chatId" params={{ chatId: id }} className="items-center gap-1.5 w-15">
                  <Avatar image={entry.avatar} size={56} />
                  <Secondary size={12}>{entry.name.split(" ")[0]}</Secondary>
                </Link>
              );
            })}
          </View>
          <Form>
            <Section header={t("Recent")}>
              {CALLS.map((call) => {
                const entry = person(call.personId)!;
                return (
                  <ListItem
                    key={call.id}
                    title={entry.name}
                    subtitle={`${direction[call.direction]} · ${listTime(call.minutesAgo)}`}
                    titleLines={1}
                    leading={<Avatar image={entry.avatar} size={40} />}
                    accessibilityLabel={t(
                      "{name}, {direction} {kind, select, video {video call} other {voice call}}, {time}",
                      {
                        name: entry.name,
                        direction: direction[call.direction],
                        kind: call.video ? "video" : "voice",
                        time: listTime(call.minutesAgo),
                      },
                    )}
                    trailing={
                      <View className="flex-row items-center gap-2.5">
                        <SmallIcon
                          name={icon(
                            call.video
                              ? "video.fill"
                              : call.direction === "outgoing"
                                ? "phone.arrow.up.right"
                                : "phone.arrow.down.left",
                          )}
                          color={call.direction === "missed" ? MISSED : undefined}
                        />
                        <IconButton
                          icon={Platform.OS === "ios" ? "info.circle" : "ic_info"}
                          title={t("Call info")}
                          onPress={() => void router.navigate({ to: "/calls/$callId", params: { callId: call.id } })}
                        />
                      </View>
                    }
                  />
                );
              })}
            </Section>
          </Form>
        </ScrollViewContent>
      </ScrollView>
    );
  },
});

function QuickAction({
  title,
  symbol,
  to,
}: {
  title: string;
  symbol: string;
  to: "/calls/new" | "/calls/schedule" | "/calls/keypad";
}) {
  return (
    <Link to={to} className="items-center gap-1.5 w-15">
      <View className="w-14 h-14 items-center justify-center rounded-[28px] bg-[#8e8e9333]">
        <SmallIcon name={icon(symbol)} size={24} />
      </View>
      <Secondary size={12}>{title}</Secondary>
    </Link>
  );
}

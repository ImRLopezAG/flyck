import { createFileRoute, Link, useRouter } from "flyck";
import { Platform } from "nitro-ui-core";
import { Form, IconButton, ListItem, Section } from "@flyck/ui";
import { ScrollView, ScrollViewContent, View } from "nitro-ui-renderer";
import { CALLS, FAVORITE_CONTACTS, person } from "../../../app/directory";
import { listTime } from "../../../app/store";
import { Avatar, icon, MISSED, Secondary, SmallIcon } from "../../../app/ui";

const DIRECTION = { incoming: "Incoming", outgoing: "Outgoing", missed: "Missed" } as const;

// Calls: quick actions and favourites in a row, then the recent calls as native grouped rows.
export const Route = createFileRoute("/_tabs/calls/")({
  screen: {
    title: "Calls",
    headerLargeTitle: true,
    headerLeftItems: [
      {
        title: "More",
        ios: { icon: "ellipsis" },
        android: { icon: "ic_more_vert" },
        menu: [{ title: "Clear call log", icon: { ios: "trash" }, destructive: true, onPress: () => {} }],
      },
    ],
    headerRightItems: [{ title: "New call", ios: { icon: "plus" }, android: { icon: "ic_add" }, to: "/new-chat" }],
  },
  component: function Calls() {
    const router = useRouter();
    return (
      <ScrollView>
        <ScrollViewContent>
          <View layout={{ flexDirection: "row", gap: 10, paddingHorizontal: 16, paddingVertical: 8 }}>
            <QuickAction title="Call" symbol="phone" />
            <QuickAction title="Schedule" symbol="calendar" />
            <QuickAction title="Keypad" symbol="circle.grid.3x3" />
            {FAVORITE_CONTACTS.slice(0, 2).map((id) => {
              const entry = person(id)!;
              return (
                <Link
                  key={id}
                  to="/chats/$chatId"
                  params={{ chatId: id }}
                  layout={{ alignItems: "center", gap: 6, width: 60 }}
                >
                  <Avatar image={entry.avatar} size={56} />
                  <Secondary size={12}>{entry.name.split(" ")[0]}</Secondary>
                </Link>
              );
            })}
          </View>
          <Form>
            <Section header="Recent">
              {CALLS.map((call) => {
                const entry = person(call.personId)!;
                return (
                  <ListItem
                    key={call.id}
                    title={entry.name}
                    subtitle={`${DIRECTION[call.direction]} · ${listTime(call.minutesAgo)}`}
                    titleLines={1}
                    leading={<Avatar image={entry.avatar} size={40} />}
                    accessibilityLabel={`${entry.name}, ${DIRECTION[call.direction]} ${call.video ? "video" : "voice"} call, ${listTime(call.minutesAgo)}`}
                    trailing={
                      <View layout={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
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
                          icon={Platform.OS === "ios" ? "info.circle" : "ic_more_vert"}
                          title="Call info"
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

function QuickAction({ title, symbol }: { title: string; symbol: string }) {
  return (
    <View layout={{ alignItems: "center", gap: 6, width: 60 }}>
      <View
        layout={{ width: 56, height: 56, alignItems: "center", justifyContent: "center" }}
        style={{ background: 0x8e8e9333, cornerRadius: 28 }}
      >
        <SmallIcon name={icon(symbol)} size={24} />
      </View>
      <Secondary size={12}>{title}</Secondary>
    </View>
  );
}

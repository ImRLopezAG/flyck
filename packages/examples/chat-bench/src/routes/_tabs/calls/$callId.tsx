import { createFileRoute, notFound, useRouter } from "flyck";
import { Form, ListItem, Section } from "@flyck/ui";
import { ScrollView, ScrollViewContent, View } from "nitro-ui-renderer";
import { CALLS, person } from "../../../app/directory";
import { listTime } from "../../../app/store";
import { Avatar, Title } from "../../../app/ui";

const minutes = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

// One call's details, pushed from the (i) button.
export const Route = createFileRoute("/_tabs/calls/$callId")({
  beforeLoad: ({ params }) => {
    if (!CALLS.some((call) => call.id === params.callId)) throw notFound();
  },
  screen: { title: "Call info" },
  component: function CallInfo() {
    const router = useRouter();
    const call = CALLS.find((entry) => entry.id === Route.useParams().callId)!;
    const entry = person(call.personId)!;
    return (
      <ScrollView>
        <ScrollViewContent>
          <View layout={{ alignItems: "center", gap: 8, paddingVertical: 20 }}>
            <Avatar image={entry.avatar} size={88} />
            <Title size={22}>{entry.name}</Title>
          </View>
          <Form>
            <Section>
              <ListItem
                title={call.video ? "Video call" : "Voice call"}
                subtitle={listTime(call.minutesAgo)}
                trailing={call.durationSeconds > 0 ? minutes(call.durationSeconds) : "Missed"}
              />
            </Section>
            <Section>
              <ListItem
                title="Message"
                icon={{ ios: "message" }}
                onPress={() => void router.navigate({ to: "/chats/$chatId", params: { chatId: entry.id } })}
              />
              <ListItem title={entry.phone} subtitle="Mobile" />
            </Section>
          </Form>
        </ScrollViewContent>
      </ScrollView>
    );
  },
});

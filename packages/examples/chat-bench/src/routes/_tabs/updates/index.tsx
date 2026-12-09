import { createFileRoute, useRouter } from "flyck";
import { Form, ListItem, Section } from "@flyck/ui";
import { ScrollView, ScrollViewContent } from "nitro-ui-renderer";
import { CHANNELS, person, UPDATES } from "../../../app/directory";
import { listTime } from "../../../app/store";
import { Avatar } from "../../../app/ui";

// Updates: today's status updates, each opening the full-screen story viewer, then channels.
export const Route = createFileRoute("/_tabs/updates/")({
  screen: { title: "Updates", headerLargeTitle: true },
  component: function Updates() {
    const router = useRouter();
    return (
      <ScrollView>
        <ScrollViewContent>
          <Form>
            <Section header="Status">
              {UPDATES.map((update) => {
                const entry = person(update.personId)!;
                return (
                  <ListItem
                    key={update.id}
                    title={entry.name}
                    subtitle={listTime(update.minutesAgo)}
                    leading={<Avatar image={entry.avatar} size={48} ring />}
                    onPress={() => void router.navigate({ to: "/story/$id", params: { id: update.id } })}
                  />
                );
              })}
            </Section>
            <Section header="Channels">
              {CHANNELS.map((channel) => (
                <ListItem
                  key={channel.id}
                  title={channel.name}
                  subtitle={channel.followers}
                  leading={<Avatar image={channel.avatar} size={48} />}
                />
              ))}
            </Section>
          </Form>
        </ScrollViewContent>
      </ScrollView>
    );
  },
});

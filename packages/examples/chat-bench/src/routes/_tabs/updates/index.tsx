import { useT } from "@flyck/i18n";
import { createFileRoute, useRouter } from "flyck";
import { Form, ListItem, Section } from "@flyck/ui";
import { ScrollView, ScrollViewContent } from "nitro-ui-renderer";
import { CHANNELS, person, UPDATES } from "../../../app/directory";
import { useListTime } from "../../../app/time";
import { Avatar } from "../../../app/ui";

// Updates: today's status updates, each opening the full-screen story viewer, then channels.
export const Route = createFileRoute("/_tabs/updates/")({
  screen: ({ t }) => ({ title: t("Updates"), headerLargeTitle: true }),
  component: function Updates() {
    const router = useRouter();
    const t = useT();
    const listTime = useListTime();
    return (
      <ScrollView>
        <ScrollViewContent>
          <Form>
            <Section header={t("Status")}>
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
            <Section header={t("Channels")}>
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

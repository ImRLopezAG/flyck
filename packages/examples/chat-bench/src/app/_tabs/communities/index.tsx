import { useT } from "@flyck/i18n";
import { createFileRoute } from "flyck";
import { Form, ListItem, Section } from "@flyck/ui";
import { ScrollView, ScrollViewContent } from "nitro-ui-renderer";
import { COMMUNITIES } from "../../../lib/directory";
import { Avatar } from "../../../components/ui";

// Communities, each a native section of its groups.
export const Route = createFileRoute("/_tabs/communities/")({
  screen: ({ t }) => ({ title: t("Communities"), headerLargeTitle: true }),
  component: function Communities() {
    const t = useT();
    return (
      <ScrollView>
        <ScrollViewContent>
          <Form>
            <Section>
              <ListItem title={t("New community")} icon={{ ios: "plus.circle.fill", android: "ic_add" }} />
            </Section>
            {COMMUNITIES.map((community) => (
              <Section key={community.id}>
                <ListItem
                  title={community.name}
                  titleWeight="semibold"
                  leading={<Avatar image={community.avatar} size={44} />}
                />
                {community.groups.map((group) => (
                  <ListItem
                    key={group}
                    title={group}
                    icon={{ ios: group === "Announcements" ? "megaphone" : "person.2" }}
                    disclosure
                  />
                ))}
              </Section>
            ))}
          </Form>
        </ScrollViewContent>
      </ScrollView>
    );
  },
});

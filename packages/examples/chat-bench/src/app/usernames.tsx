import { useT } from "@flyck/i18n";
import { createFileRoute } from "flyck";
import { Form, ListItem, Section } from "@flyck/ui";
import { ScrollView, ScrollViewContent } from "nitro-ui-renderer";
import { ME } from "../lib/directory";
import { signedIn } from "./modules/helpers/guard";
import { useProfile } from "../lib/profile";

// Every username on the account, opened from "and 2 more" on You.
export const Route = createFileRoute("/usernames")({
  middleware: [signedIn],
  presentation: "sheet",
  sheet: { detents: ["medium"], grabber: true },
  screen: ({ t }) => ({ title: t("Usernames") }),
  component: function Usernames() {
    const t = useT();
    const username = useProfile((profile) => profile.username);
    return (
      <ScrollView>
        <ScrollViewContent>
          <Form>
            <Section footer={t("People can find you by any of these usernames.")}>
              <ListItem title={`@${username}`} trailing={t("Primary")} />
              {ME.otherUsernames.map((name) => (
                <ListItem key={name} title={`@${name}`} />
              ))}
            </Section>
          </Form>
        </ScrollViewContent>
      </ScrollView>
    );
  },
});

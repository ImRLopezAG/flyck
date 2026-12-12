import { useT } from "@flyck/i18n";
import { createFileRoute } from "flyck";
import { Form, Icon, ListItem, Section, toast } from "@flyck/ui";
import { ScrollView, ScrollViewContent } from "nitro-ui-renderer";
import { ME } from "../lib/directory";
import { signedIn } from "./modules/helpers/guard";
import { useProfile } from "../lib/profile";
import { ACCENT, Avatar, MyAvatar } from "../components/ui";

// The account switcher, opened from the chevron beside the name on You.
export const Route = createFileRoute("/accounts")({
  middleware: [signedIn],
  presentation: "sheet",
  sheet: { detents: ["medium"], grabber: true },
  screen: ({ t }) => ({ title: t("Accounts") }),
  component: function Accounts() {
    const t = useT();
    const profile = useProfile();
    return (
      <ScrollView>
        <ScrollViewContent>
          <Form>
            <Section>
              <ListItem
                title={profile.name}
                subtitle={`@${profile.username}`}
                leading={<MyAvatar size={40} />}
                trailing={
                  <Icon icon={{ ios: "checkmark.circle.fill", android: "check_circle" }} size={22} color={ACCENT} />
                }
              />
              {ME.otherAccounts.map((account) => (
                <ListItem
                  key={account.username}
                  title={account.name}
                  subtitle={`@${account.username}`}
                  leading={<Avatar image={account.avatar} size={40} />}
                  onPress={() => void toast({ title: t("Switching accounts isn't part of this example") })}
                />
              ))}
            </Section>
            <Section>
              <ListItem
                title={t("Add account")}
                icon={{ ios: "plus.circle", android: "add" }}
                onPress={() => void toast({ title: t("Add account") })}
              />
            </Section>
          </Form>
        </ScrollViewContent>
      </ScrollView>
    );
  },
});

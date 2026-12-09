import { createFileRoute, Link, useRouter } from "flyck";
import { Button, Form, ListItem, Section } from "@flyck/ui";
import { ScrollView, ScrollViewContent, View } from "nitro-ui-renderer";
import { ME } from "../../../app/directory";
import { useProfile } from "../../../app/profile";
import { Avatar, Secondary, SmallIcon, Title, icon } from "../../../app/ui";

// You: the profile header, Edit and Share, and the account's grouped rows. Settings opens as a
// modal from the bar.
export const Route = createFileRoute("/_tabs/you/")({
  screen: {
    title: "You",
    headerLargeTitle: true,
    headerRightItems: [{ title: "Settings", to: "/settings" }],
  },
  component: function You() {
    const router = useRouter();
    const profile = useProfile();
    return (
      <ScrollView>
        <ScrollViewContent>
          <Link
            to="/you/profile"
            layout={{ flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 16, paddingVertical: 12 }}
          >
            <Avatar image={ME.avatar} size={72} />
            <View layout={{ flex: 1, gap: 2 }}>
              <Title size={22}>{profile.name}</Title>
              <Secondary>{`@${profile.username}`}</Secondary>
              <Secondary size={13}>{profile.about}</Secondary>
            </View>
            <SmallIcon name={icon("chevron.right")} />
          </Link>
          <View layout={{ flexDirection: "row", gap: 12, paddingHorizontal: 16, paddingBottom: 8 }}>
            <Button title="Edit" icon="pencil" layout={{ flex: 1 }} to="/you/profile" />
            <Button
              title="Share"
              icon="square.and.arrow.up"
              layout={{ flex: 1 }}
              onPress={() => void shareProfile(profile.username)}
            />
          </View>
          <Form>
            <Section>
              <ListItem
                title="Subscriptions"
                icon={{ ios: "star.circle", android: "ic_star" }}
                trailing="↗"
                onPress={() => void router.navigate({ to: "/premium" })}
              />
            </Section>
            <Section>
              <ListItem title="Live location" icon={{ ios: "location.circle" }} trailing="Off" disclosure />
              <ListItem title="Linked devices" icon={{ ios: "laptopcomputer.and.iphone" }} trailing="1" disclosure />
            </Section>
            <Section>
              <ListItem title="Starred" icon={{ ios: "star" }} disclosure />
              <ListItem title="Events" icon={{ ios: "calendar" }} disclosure />
            </Section>
            <Section>
              <ListItem title="Lists" icon={{ ios: "list.bullet" }} disclosure />
              <ListItem title="Broadcasts" icon={{ ios: "megaphone" }} disclosure />
            </Section>
          </Form>
        </ScrollViewContent>
      </ScrollView>
    );
  },
});

/** Shares the profile link through the native share sheet. Filled in with @flyck/share. */
async function shareProfile(_username: string): Promise<void> {}

import { useFlag } from "@flyck/flags";
import { useT } from "@flyck/i18n";
import { createFileRoute, Link, useRouter } from "flyck";
import { Button, Form, ListItem, Section, toast } from "@flyck/ui";
import { ScrollView, ScrollViewContent, View, type ViewRef } from "nitro-ui-renderer";
import { useRef } from "react";
import { share } from "@flyck/share";
import { ME } from "../../../app/directory";
import { useProfile } from "../../../app/profile";
import { Avatar, Secondary, SmallIcon, Title, icon } from "../../../app/ui";

// You: the profile header, Edit and Share, and the account's grouped rows. Settings opens as a
// modal from the bar.
export const Route = createFileRoute("/_tabs/you/")({
  screen: ({ t }) => ({
    title: t("You"),
    headerLargeTitle: true,
    headerRightItems: [{ title: t("Settings"), to: "/settings" }],
  }),
  component: function You() {
    const router = useRouter();
    const t = useT();
    const profile = useProfile();
    const premium = useFlag("premium");
    const shareButton = useRef<ViewRef>(null);
    const shareProfile = () =>
      void share({
        title: t("My Flyck Chat profile"),
        message: t("Chat with me on Flyck Chat: @{username}", { username: profile.username }),
        anchor: shareButton.current,
      }).catch(() => toast.error({ title: t("Could not share your profile") }));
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
            <Button title={t("Edit")} icon="pencil" layout={{ flex: 1 }} to="/you/profile" />
            <View ref={shareButton} layout={{ flex: 1 }}>
              <Button title={t("Share")} icon="square.and.arrow.up" layout={{ flex: 1 }} onPress={shareProfile} />
            </View>
          </View>
          <Form>
            {premium ? (
              <Section>
                <ListItem
                  title={t("Subscriptions")}
                  icon={{ ios: "star.circle", android: "ic_star" }}
                  trailing="↗"
                  onPress={() => void router.navigate({ to: "/premium" })}
                />
              </Section>
            ) : null}
            <Section>
              <ListItem title={t("Live location")} icon={{ ios: "location.circle" }} trailing={t("Off")} disclosure />
              <ListItem
                title={t("Linked devices")}
                icon={{ ios: "laptopcomputer.and.iphone" }}
                trailing="1"
                disclosure
              />
            </Section>
            <Section>
              <ListItem title={t("Starred")} icon={{ ios: "star" }} disclosure />
              <ListItem title={t("Events")} icon={{ ios: "calendar" }} disclosure />
            </Section>
            <Section>
              <ListItem title={t("Lists")} icon={{ ios: "list.bullet" }} disclosure />
              <ListItem title={t("Broadcasts")} icon={{ ios: "megaphone" }} disclosure />
            </Section>
          </Form>
        </ScrollViewContent>
      </ScrollView>
    );
  },
});

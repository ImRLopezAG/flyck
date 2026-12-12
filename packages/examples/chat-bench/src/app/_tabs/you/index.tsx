import { useT } from "@flyck/i18n";
import { createFileRoute, useRouter, useTheme } from "flyck";
import { Form, Icon, ListItem, Section, toast } from "@flyck/ui";
import { ScrollView, ScrollViewContent, Text, View, type ViewRef } from "nitro-ui-renderer";
import { useRef } from "react";
import { share } from "@flyck/share";
import { ME } from "../../../lib/directory";
import { useProfile } from "../../../lib/profile";
import { MyAvatar, Pill, Pressable, Secondary, Title } from "../../../components/ui";
import type { YouPage } from "./page.$page";

// You: the avatar with its note, the name and usernames, Edit and Share, and the account's grouped
// rows. Settings opens as a modal from the bar.
export const Route = createFileRoute("/_tabs/you/")({
  screen: ({ t }) => ({
    title: t("You"),
    headerRightItems: [{ title: t("Settings"), to: "/settings" }],
  }),
  component: function You() {
    const router = useRouter();
    const t = useT();
    const { colors } = useTheme();
    const profile = useProfile();
    const shareButton = useRef<ViewRef>(null);
    const open = (page: YouPage) => void router.navigate({ to: "/you/page/$page", params: { page } });
    const shareProfile = () =>
      void share({
        title: t("My Flyck Chat profile"),
        message: t("Chat with me on Flyck Chat: @{username}", { username: profile.username }),
        anchor: shareButton.current,
      }).catch(() => toast.error({ title: t("Could not share your profile") }));
    const external = (
      <Text fontSize={17} color={colors.secondaryText} numberOfLines={1} iosRenderer="core-text">
        ↗
      </Text>
    );
    return (
      <ScrollView>
        <ScrollViewContent>
          <View layout={{ alignItems: "center", paddingTop: 8, paddingHorizontal: 16, gap: 4 }}>
            {profile.note === "" ? null : <NoteBubble text={profile.note} />}
            <Pressable onPress={() => void router.navigate({ to: "/you/profile" })}>
              <MyAvatar size={104} />
            </Pressable>
            <View layout={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 10 }}>
              <Title size={24} weight="bold">
                {profile.name}
              </Title>
              <Pressable
                onPress={() => void router.navigate({ to: "/accounts" })}
                layout={{ width: 26, height: 26, alignItems: "center", justifyContent: "center" }}
                style={{ background: colors.card, cornerRadius: 13 }}
              >
                <Icon
                  icon={{ ios: "chevron.down", android: "expand_more" }}
                  size={13}
                  color={colors.text}
                  accessibilityLabel={t("Switch account")}
                />
              </Pressable>
            </View>
            <Pressable onPress={() => void router.navigate({ to: "/usernames" })}>
              <Secondary>
                {t("@{username} and {count} more", { username: profile.username, count: ME.otherUsernames.length })}
              </Secondary>
            </Pressable>
          </View>
          <View layout={{ flexDirection: "row", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8 }}>
            <Pill title={t("Edit")} grow height={40} onPress={() => void router.navigate({ to: "/you/profile" })} />
            <View ref={shareButton} layout={{ flex: 1 }}>
              <Pill title={t("Share")} grow height={40} onPress={shareProfile} />
            </View>
          </View>
          <Form>
            <Section>
              <ListItem
                title={t("Subscriptions")}
                icon={{ ios: "star.circle", android: "ic_star" }}
                trailing={external}
                onPress={() => void router.navigate({ to: "/premium" })}
              />
            </Section>
            <Section>
              <ListItem
                title={t("Live location")}
                icon={{ ios: "location.circle", android: "ic_location_on" }}
                trailing={t("None")}
                disclosure
                onPress={() => open("live-location")}
              />
              <ListItem
                title={t("Linked devices")}
                icon={{ ios: "laptopcomputer.and.iphone", android: "ic_devices" }}
                trailing={t("1 device")}
                disclosure
                onPress={() => open("linked-devices")}
              />
            </Section>
            <Section>
              <ListItem
                title={t("Starred")}
                icon={{ ios: "star", android: "star" }}
                disclosure
                onPress={() => open("starred")}
              />
              <ListItem
                title={t("Events")}
                icon={{ ios: "calendar", android: "ic_event" }}
                disclosure
                onPress={() => open("events")}
              />
            </Section>
            <Section>
              <ListItem
                title={t("Lists")}
                icon={{ ios: "list.bullet", android: "ic_list" }}
                disclosure
                onPress={() => open("lists")}
              />
              <ListItem
                title={t("Broadcasts")}
                icon={{ ios: "megaphone", android: "notifications" }}
                disclosure
                onPress={() => open("broadcasts")}
              />
            </Section>
            <Section>
              <ListItem
                title={t("What's new")}
                icon={{ ios: "sparkles", android: "ic_open_in_new" }}
                trailing={external}
                onPress={() => open("whats-new")}
              />
            </Section>
          </Form>
        </ScrollViewContent>
      </ScrollView>
    );
  },
});

/** The note over the avatar: a rounded bubble with a small tail pointing at it. */
function NoteBubble({ text }: { text: string }) {
  const { colors } = useTheme();
  return (
    <View layout={{ alignItems: "center", marginBottom: -6 }}>
      <View
        layout={{ paddingHorizontal: 12, paddingVertical: 7, maxWidth: 220 }}
        style={{ background: colors.card, cornerRadius: 16 }}
      >
        <Text fontSize={13} color={colors.text} numberOfLines={2} iosRenderer="label">
          {text}
        </Text>
      </View>
      <View
        layout={{ width: 10, height: 10, marginTop: -5 }}
        style={{ background: colors.card, cornerRadius: 2, rotate: 45 }}
      />
    </View>
  );
}

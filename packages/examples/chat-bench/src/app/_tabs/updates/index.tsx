import { useT } from "@flyck/i18n";
import { createFileRoute, useRouter, useTheme } from "flyck";
import { CollapsibleSection, Form, Icon, ListItem, Section, SegmentedRing, toast } from "@flyck/ui";
import { ScrollView, ScrollViewContent, View } from "nitro-ui-renderer";
import { useAgo } from "../../modules/hooks/time";
import {
  CHANNEL_SUGGESTIONS,
  dismissSuggestion,
  followerCount,
  MY_STATUS,
  setGroupOpen,
  statusOf,
  statusPeople,
  toggleFollow,
  useSeenSegments,
  useStatusGroups,
  useUpdates,
  type ChannelSuggestion,
  type UpdatesGroup,
} from "../../modules/store/updates";
import { ACCENT, Avatar, MyAvatar, Pill, Pressable, RoundIconButton, Secondary, Title } from "../../../components/ui";

/** A status row's ring and avatar. */
const RING = 56;
/** Where the line between status rows starts: the row's padding, the ring and the gap. */
const TEXT_INSET = 16 + RING + 12;
const SEEN = 0x8e8e9399;

// Updates: my status, everyone else's grouped as Recent, Viewed and Hidden, then channels to
// follow. The large title folds into the bar as the list scrolls.
export const Route = createFileRoute("/_tabs/updates/")({
  screen: ({ t }) => ({
    title: t("Updates"),
    headerLargeTitle: true,
    headerLeftItems: [
      {
        title: t("More"),
        ios: { icon: "ellipsis" },
        android: { icon: "ic_more_vert" },
        menu: [
          {
            title: t("Status privacy"),
            icon: { ios: "lock" },
            onPress: () => void toast({ title: t("Status privacy") }),
          },
          {
            title: t("Create channel"),
            icon: { ios: "plus" },
            onPress: () => void toast({ title: t("Create channel") }),
          },
        ],
      },
    ],
  }),
  component: function Updates() {
    const t = useT();
    const groups = useStatusGroups();
    const open = useUpdates((state) => state.open);
    const toggle = (group: UpdatesGroup) => (next: boolean) => setGroupOpen(group, next);
    return (
      <ScrollView>
        <ScrollViewContent>
          <Form>
            <Section header={t("Status")}>
              <MyStatusRow />
            </Section>
            {groups.recent.length === 0 ? null : (
              <CollapsibleSection
                title={t("Recent updates")}
                expanded={open.recent}
                onToggle={toggle("recent")}
                separatorInset={TEXT_INSET}
              >
                {groups.recent.map((id) => (
                  <StatusRow key={id} personId={id} />
                ))}
              </CollapsibleSection>
            )}
            {groups.viewed.length === 0 ? null : (
              <CollapsibleSection
                title={t("Viewed updates")}
                expanded={open.viewed}
                onToggle={toggle("viewed")}
                separatorInset={TEXT_INSET}
              >
                {groups.viewed.map((id) => (
                  <StatusRow key={id} personId={id} />
                ))}
              </CollapsibleSection>
            )}
            {groups.hidden.length === 0 ? null : (
              <CollapsibleSection
                title={t("Hidden updates")}
                expanded={open.hidden}
                onToggle={toggle("hidden")}
                separatorInset={TEXT_INSET}
              >
                {groups.hidden.map((id) => (
                  <StatusRow key={id} personId={id} />
                ))}
              </CollapsibleSection>
            )}
            <Channels />
          </Form>
        </ScrollViewContent>
      </ScrollView>
    );
  },
});

function MyStatusRow() {
  const t = useT();
  const router = useRouter();
  const ago = useAgo();
  const segments = useSeenSegments("me");
  return (
    <ListItem
      title={t("My status")}
      titleWeight="semibold"
      subtitle={ago(MY_STATUS.items.at(-1)!.minutesAgo)}
      leading={
        <SegmentedRing size={RING} segments={segments} color={ACCENT} seenColor={SEEN}>
          <MyAvatar size={RING - 8} />
        </SegmentedRing>
      }
      trailing={
        <View layout={{ flexDirection: "row", gap: 10 }}>
          <RoundIconButton
            name={{ ios: "camera", android: "ic_add_a_photo" }}
            label={t("Add photo status")}
            onPress={() => void toast({ title: t("Add photo status") })}
          />
          <RoundIconButton
            name={{ ios: "pencil", android: "edit" }}
            label={t("Add text status")}
            onPress={() => void toast({ title: t("Add text status") })}
          />
        </View>
      }
      onPress={() => void router.navigate({ to: "/story/$id", params: { id: "me" } })}
    />
  );
}

/** A person's status: a ring per story around the avatar, the name and when the newest came. */
function StatusRow({ personId }: { personId: string }) {
  const router = useRouter();
  const ago = useAgo();
  const segments = useSeenSegments(personId);
  const entry = statusPeople.get(personId)!;
  const newest = statusOf(personId)!.items.at(-1)!;
  return (
    <ListItem
      title={entry.name}
      titleWeight="semibold"
      subtitle={ago(newest.minutesAgo)}
      leading={
        <SegmentedRing size={RING} segments={segments} color={ACCENT} seenColor={SEEN}>
          <Avatar image={entry.avatar} size={RING - 8} />
        </SegmentedRing>
      }
      onPress={() => void router.navigate({ to: "/story/$id", params: { id: personId } })}
    />
  );
}

function Channels() {
  const t = useT();
  const open = useUpdates((state) => state.open.channels);
  const dismissed = useUpdates((state) => state.dismissed);
  const suggestions = CHANNEL_SUGGESTIONS.filter((channel) => !dismissed[channel.id]);
  return (
    <View layout={{ flexDirection: "column", gap: 12 }}>
      <View layout={{ flexDirection: "column", gap: 4, paddingHorizontal: 4, paddingTop: 8 }}>
        <Title size={22} weight="bold">
          {t("Channels")}
        </Title>
        <Secondary size={14} lines={3}>
          {t("Stay updated on topics that matter to you. Find channels to follow below.")}
        </Secondary>
      </View>
      {suggestions.length === 0 ? null : (
        <CollapsibleSection
          title={t("Find channels to follow")}
          expanded={open}
          onToggle={(next) => setGroupOpen("channels", next)}
          separatorInset={16 + 48 + 12}
        >
          {suggestions.map((channel) => (
            <ChannelRow key={channel.id} channel={channel} />
          ))}
        </CollapsibleSection>
      )}
      <View layout={{ flexDirection: "column", gap: 10 }}>
        <Pill
          title={t("Explore more")}
          icon={{ ios: "square.grid.2x2", android: "ic_grid_view" }}
          height={44}
          onPress={() => void toast({ title: t("Explore more") })}
        />
        <Pill
          title={t("Create channel")}
          icon={{ ios: "plus", android: "add" }}
          height={44}
          onPress={() => void toast({ title: t("Create channel") })}
        />
      </View>
    </View>
  );
}

function ChannelRow({ channel }: { channel: ChannelSuggestion }) {
  const t = useT();
  const { colors } = useTheme();
  const following = useUpdates((state) => state.following[channel.id] === true);
  const followers = t("{count} followers", { count: followerCount(channel.followers) });
  return (
    <ListItem
      title={channel.name}
      leading={<Avatar image={channel.avatar} size={48} />}
      field={
        <View layout={{ flexDirection: "column", gap: 2, flexShrink: 1 }}>
          <View layout={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <Title size={16}>{channel.name}</Title>
            {channel.verified ? (
              <Icon
                icon={{ ios: "checkmark.seal.fill", android: "check_circle" }}
                size={14}
                color={ACCENT}
                accessibilityLabel={t("Verified")}
              />
            ) : null}
          </View>
          <Secondary size={14}>{followers}</Secondary>
        </View>
      }
      trailing={
        <View layout={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Pill
            title={following ? t("Following") : t("Follow")}
            filled={!following}
            height={30}
            onPress={() => toggleFollow(channel.id)}
          />
          <Pressable
            onPress={() => dismissSuggestion(channel.id)}
            layout={{ width: 24, height: 24, alignItems: "center", justifyContent: "center" }}
          >
            <Icon
              icon={{ ios: "xmark", android: "close" }}
              size={14}
              color={colors.secondaryText}
              accessibilityLabel={t("Dismiss {name}", { name: channel.name })}
            />
          </Pressable>
        </View>
      }
    />
  );
}

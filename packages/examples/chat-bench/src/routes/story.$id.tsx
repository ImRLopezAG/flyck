import { createFileRoute, notFound } from "flyck";
import { Image, Text, View, useSafeAreaInsets } from "nitro-ui-renderer";
import { person, UPDATES } from "../app/directory";
import { useListTime } from "../app/time";
import { Avatar } from "../app/ui";
import { signedIn } from "../app/guard";

// A status update, full screen. It can't be swiped away on iOS, so it has a Close bar item.
export const Route = createFileRoute("/story/$id")({
  middleware: [signedIn],
  beforeLoad: ({ params }) => {
    if (!UPDATES.some((update) => update.id === params.id)) throw notFound();
  },
  presentation: "fullScreen",
  screen: ({ params, t }) => ({
    title: person(params.id)?.name ?? "",
    headerLeftItems: [
      { title: t("Close"), ios: { icon: "xmark", systemItem: "close" }, android: { icon: "ic_close" }, to: "/updates" },
    ],
  }),
  component: function Story() {
    const update = UPDATES.find((entry) => entry.id === Route.useParams().id)!;
    const entry = person(update.personId)!;
    const insets = useSafeAreaInsets();
    const listTime = useListTime();
    return (
      <View className="flex-1 bg-black">
        <Image image={update.photo} resizeMode="cover" className="absolute inset-0" />
        <View layout={{ flexDirection: "row", alignItems: "center", gap: 10, padding: 16, marginTop: insets.top }}>
          <Avatar image={entry.avatar} size={36} />
          <Text fontSize={16} fontWeight="semibold" color={0xffffffff} numberOfLines={1} iosRenderer="core-text">
            {entry.name}
          </Text>
          <Text fontSize={14} color={0xffffffcc} numberOfLines={1} iosRenderer="core-text">
            {listTime(update.minutesAgo)}
          </Text>
        </View>
      </View>
    );
  },
});

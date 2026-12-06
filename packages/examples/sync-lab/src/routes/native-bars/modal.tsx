import { createFileRoute, useRouter } from "nitro-router";
import { Text } from "../../components/Text";
import { Screen } from "../../components/Screen";

// A plain modal: a page sheet on iOS and a full-screen dialog on Android, themed like a pushed screen.
export const Route = createFileRoute("/native-bars/modal")({
  presentation: "modal",
  component: function Modal() {
    const router = useRouter();
    Route.useScreenOptions({
      title: "Modal",
      headerLargeTitle: true,
      headerRightItems: [{ title: "Done", style: "prominent", onPress: () => router.history.back() }],
      headerSearch: {
        placeholder: "Search",
        param: "q",
        scopes: {
          param: "scope",
          items: [
            { value: "all", title: "All" },
            { value: "recent", title: "Recent" },
            { value: "shared", title: "Shared" },
          ],
        },
      },
    });
    return (
      <Screen>
        <Text>Header items, search and the theme tint work in a modal too.</Text>
      </Screen>
    );
  },
});

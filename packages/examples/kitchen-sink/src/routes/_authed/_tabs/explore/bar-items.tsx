import { createFileRoute } from "nitro-router";
import { Text } from "../../../../components/Text";
import { useState } from "react";
import { Screen } from "../../../../components/Screen";

// Native bar buttons: a plain action, one that navigates, and one that opens a menu.
export const Route = createFileRoute("/_authed/_tabs/explore/bar-items")({
  screen: {
    title: "Bar items",
    headerRightItems: [
      { icon: "star", title: "Favourite note", android: { icon: "ic_star" }, to: "/notes/$id", params: { id: "42" } },
      {
        icon: "ellipsis.circle",
        title: "More",
        android: { icon: "ic_more_vert" },
        menu: [
          { title: "Open the sheet", to: "/explore/sheet" },
          { title: "Open note 1", to: "/notes/$id", params: { id: "1" } },
          { title: "Delete", destructive: true },
        ],
      },
    ],
  },
  component: function BarItems() {
    const [last, setLast] = useState("nothing yet");
    // Screen options set from the component can use its state.
    Route.useScreenOptions({
      toolbarItems: [
        { icon: "tray.and.arrow.down", title: "Archive", onPress: () => setLast("Archive") },
        { icon: "square.and.arrow.up", title: "Share", onPress: () => setLast("Share") },
      ],
    });
    return (
      <Screen>
        <Text>The star and the menu are native buttons in the navigation bar.</Text>
        <Text>{`Toolbar pressed: ${last}`}</Text>
      </Screen>
    );
  },
});

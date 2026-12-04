import { createFileRoute } from "nitro-router";
import { Text } from "nitro-ui-renderer";
import { Button, ContextMenu, HStack, IconButton, Menu, SegmentedControl, VStack } from "nitro-router/ui";
import { useState } from "react";
import { Screen } from "../components/Screen";

// Native controls with typed targets, and native bar buttons in the header.
export const Route = createFileRoute("/ui")({
  screen: {
    title: "Native UI",
    headerRightItems: [
      { icon: "square.and.arrow.up", title: "Share", onPress: () => console.log("[ui] share") },
      {
        icon: "ellipsis.circle",
        title: "More",
        menu: [
          { title: "Fast data", to: "/data/fast" },
          { title: "Note 42", to: "/notes/$id", params: { id: "42" } },
          { title: "Delete", destructive: true },
        ],
      },
    ],
  },
  component: function NativeUi() {
    const [range, setRange] = useState(0);
    return (
      <Screen>
        <VStack spacing={12}>
          <Button title="Fast data (preloads on press-in)" to="/data/fast" ios={{ variant: "prominent" }} />
          <HStack spacing={8}>
            <Button title="Glass" ios={{ variant: "glass" }} android={{ variant: "tonal" }} />
            <Button title="Delete" role="destructive" android={{ variant: "outlined" }} />
            <Button title="Saving" loading />
            <IconButton title="Add" icon="plus" android={{ icon: "ic_input_add" }} />
          </HStack>
          <Menu
            title="Open…"
            icon="chevron.down"
            items={[
              { title: "Fast data", to: "/data/fast" },
              { title: "Note 7", to: "/notes/$id", params: { id: "7" } },
            ]}
          />
          <SegmentedControl segments={["Day", "Week", "Month"]} selectedIndex={range} onChange={setRange} />
          <Text>{`range: ${["Day", "Week", "Month"][range]}`}</Text>
          <ContextMenu items={[{ title: "Open note 9", to: "/notes/$id", params: { id: "9" } }]}>
            <Text>Long-press me for a context menu</Text>
          </ContextMenu>
        </VStack>
      </Screen>
    );
  },
});

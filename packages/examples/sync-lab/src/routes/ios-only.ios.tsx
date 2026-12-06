import { createFileRoute } from "nitro-router";
import { createListDataSource, List, ScrollView, ScrollViewContent, View } from "nitro-ui-renderer";
import { Text } from "../components/Text";
import { Button, SwipeActions, VStack } from "nitro-router/ui";
import { ColorPicker, ControlGroup, DisclosureGroup, Gauge, Overlay, Popover } from "nitro-router/ui/ios";
import { useMemo, useState } from "react";

type Rows = { row: string };
const SWIPE_ACTIONS = [
  { title: "Flag", icon: "flag.fill", color: "#FF9500" },
  { title: "Delete", icon: "trash", destructive: true },
];

// The iOS-only components; Android has no such route and shows the not-found screen.
export const Route = createFileRoute("/ios-only")({
  screen: { title: "iOS only" },
  component: function IosOnly() {
    const [color, setColor] = useState("#5B8DEF");
    const [level, setLevel] = useState(0.6);
    const [open, setOpen] = useState(false);
    const [swiped, setSwiped] = useState("none");
    const rows = useMemo(() => {
      const source = createListDataSource<Rows>();
      source.replaceData(["Inbox", "Drafts"].map((label) => ({ key: label, type: "row" as const, data: label })));
      return source;
    }, []);
    return (
      <ScrollView>
        <ScrollViewContent>
          <VStack spacing={12} layout={{ padding: 16 }}>
            <View layout={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
              <ColorPicker value={color} onChange={setColor} title="Accent" />
              <Text>{`color: ${color}`}</Text>
            </View>
            <Gauge value={level} label="Level" />
            <Gauge value={level} label="Ring" gaugeStyle="circular" />
            <ControlGroup>
              <Button title="Less" ios={{ variant: "plain" }} onPress={() => setLevel((v) => Math.max(0, v - 0.1))} />
              <Button title="More" ios={{ variant: "plain" }} onPress={() => setLevel((v) => Math.min(1, v + 0.1))} />
            </ControlGroup>
            <DisclosureGroup title="Details">
              <Text>Hidden details</Text>
            </DisclosureGroup>
            <Popover open={open} onDismiss={() => setOpen(false)} content={<Text>Popover body</Text>}>
              <Button title="Show popover" onPress={() => setOpen(true)} />
            </Popover>
            <Overlay
              alignment="topTrailing"
              overlay={<View layout={{ width: 24, height: 24 }} style={{ background: "#FF3B30", cornerRadius: 12 }} />}
            >
              <View layout={{ height: 60 }} style={{ background: "#5B8DEF", cornerRadius: 8 }} />
            </Overlay>
            <View layout={{ height: 120 }}>
              <List
                dataSource={rows}
                layout={{ flexGrow: 1 }}
                renderers={{
                  row: ({ item }) => (
                    <SwipeActions
                      trailing={SWIPE_ACTIONS.map((action) => ({
                        ...action,
                        onPress: () => setSwiped(`${item.data}:${action.title}`),
                      }))}
                    >
                      <View
                        layout={{ height: 56, paddingHorizontal: 16, justifyContent: "center" }}
                        style={{ background: "#FFFFFF" }}
                      >
                        <Text>{item.data}</Text>
                      </View>
                    </SwipeActions>
                  ),
                }}
              />
            </View>
            <Text>{`swiped: ${swiped}`}</Text>
          </VStack>
        </ScrollViewContent>
      </ScrollView>
    );
  },
});

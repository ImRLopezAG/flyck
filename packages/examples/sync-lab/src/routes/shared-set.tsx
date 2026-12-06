import { createFileRoute } from "nitro-router";
import { createListDataSource, ScrollView, ScrollViewContent, View, useSafeAreaInsets } from "nitro-ui-renderer";
import { Text } from "../components/Text";
import { Platform } from "nitro-ui-core";
import {
  Box,
  Divider,
  Form,
  HStack,
  Icon,
  Label,
  LazyColumn,
  ListItem,
  Pager,
  Section,
  Spacer,
  Switch,
  VStack,
  ZStack,
} from "nitro-router/ui";
import { useMemo, useState } from "react";

const homeIcon = "ic_home";
type LazyRows = { row: string };
const PAGE_COLORS = ["#5B8DEF", "#43B581", "#F0A04B"];

// Divider, Icon, Label, Pager, Form with Sections and ListItems, and the layout aliases.
export const Route = createFileRoute("/shared-set")({
  screen: { title: "Shared set" },
  component: function SharedSet() {
    const [page, setPage] = useState(0);
    const [wifi, setWifi] = useState(true);
    const [tapped, setTapped] = useState("none");
    const lazy = useMemo(() => {
      const source = createListDataSource<LazyRows>();
      source.replaceData(
        ["Lazy 1", "Lazy 2", "Lazy 3"].map((label) => ({ key: label, type: "row" as const, data: label })),
      );
      return source;
    }, []);
    // The last row clears Android's gesture bar; UIKit insets the iOS scroll view for the home indicator itself.
    const insets = useSafeAreaInsets();
    const bottom = Platform.OS === "ios" ? 0 : insets.bottom;
    return (
      <ScrollView>
        <ScrollViewContent>
          <VStack spacing={10} layout={{ padding: 16, paddingBottom: bottom + 16 }}>
            <HStack spacing={12} layout={{ alignItems: "center" }}>
              <Icon icon={{ ios: "house", android: homeIcon }} size={32} />
              <Icon icon={{ ios: "star.fill", android: "ic_star" }} />
              <Label title="Home" icon={{ ios: "house", android: homeIcon }} />
              <Spacer />
              <Text>end</Text>
            </HStack>
            <Divider />
            <Pager index={page} onIndexChange={setPage} layout={{ height: 120 }}>
              {PAGE_COLORS.map((color, index) => (
                <View
                  key={color}
                  layout={{ flexGrow: 1, alignItems: "center", justifyContent: "center" }}
                  style={{ background: color }}
                >
                  <Text color="#FFFFFF" fontSize={22}>{`Page ${index + 1}`}</Text>
                </View>
              ))}
            </Pager>
            <Text>{`pager: ${page}`}</Text>
            <Form layout={{ marginHorizontal: -16 }}>
              <Section header="Network" footer="Rows grouped in a section.">
                <ListItem
                  title="Wi-Fi"
                  icon={{ ios: "wifi", android: "ic_wifi" }}
                  trailing={<Switch value={wifi} onChange={setWifi} />}
                />
                <ListItem title="Bluetooth" subtitle="Connected" trailing="On" onPress={() => setTapped("Bluetooth")} />
                <ListItem title="About" onPress={() => setTapped("About")} />
              </Section>
            </Form>
            <Text>{`tapped: ${tapped}`}</Text>
            <HStack spacing={8} layout={{ height: 60 }}>
              <ZStack layout={{ width: 60 }}>
                <View layout={{ width: 60, height: 60 }} style={{ background: "#5B8DEF" }} />
                <Text color="#FFFFFF">Z</Text>
              </ZStack>
              <Box layout={{ width: 60 }}>
                <View layout={{ width: 60, height: 60 }} style={{ background: "#43B581" }} />
                <Text color="#FFFFFF">Box</Text>
              </Box>
              <Divider vertical />
              <LazyColumn
                layout={{ flexGrow: 1 }}
                dataSource={lazy}
                renderers={{ row: ({ item }) => <Text>{item.data}</Text> }}
              />
            </HStack>
          </VStack>
        </ScrollViewContent>
      </ScrollView>
    );
  },
});

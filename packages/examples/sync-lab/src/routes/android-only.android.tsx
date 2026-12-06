import { createFileRoute, getColorSchemePreference, useTheme } from "nitro-router";
import { ScrollView, ScrollViewContent, View } from "nitro-ui-renderer";
import { Text } from "../components/Text";
import { Button, SegmentedControl, VStack } from "nitro-router/ui";
import {
  Badge,
  BadgedBox,
  Card,
  Carousel,
  Checkbox,
  Chip,
  FloatingActionButton,
  MaterialTheme,
  RadioButton,
  Snackbar,
  SplitButtonLayout,
  Surface,
  ToggleButton,
  Tooltip,
} from "nitro-router/ui/android";
import { useState } from "react";

// The themed card's own roles per scheme: its text and chip labels keep the app's on-surface
// colour, so a light fill in dark mode would leave them light on light.
const THEMED_CARD = {
  light: { surface: "#FFE0B2", surfaceContainer: "#C8E6C9", secondaryContainer: "#FFCC80" },
  dark: { surface: "#4E342E", surfaceContainer: "#1B5E20", secondaryContainer: "#6D4C41" },
};

// The app's own scheme setting, so a forced switch can be watched on these controls.
const SCHEMES = ["system", "light", "dark"] as const;

const CAROUSEL = [
  { title: "Mountains", color: "#5B8DEF", icon: "ic_menu_camera" },
  { title: "Lakes", color: "#34A853", icon: "ic_menu_gallery" },
  { title: "Cities", color: "#FB8C00", icon: "ic_menu_mapmode" },
  { title: "Deserts", color: "#AB47BC", icon: "ic_menu_compass" },
];

// The Android-only components; iOS has no such route and shows the not-found screen.
export const Route = createFileRoute("/android-only")({
  screen: { title: "Android only" },
  component: function AndroidOnly() {
    const [agree, setAgree] = useState(false);
    const [size, setSize] = useState("M");
    const [bold, setBold] = useState(false);
    const [filter, setFilter] = useState(true);
    const [last, setLast] = useState("none");
    const { colorScheme, setColorScheme } = useTheme();
    const [scheme, setScheme] = useState<(typeof SCHEMES)[number]>(getColorSchemePreference);
    return (
      <ScrollView>
        <ScrollViewContent>
          <VStack spacing={12} layout={{ padding: 16 }}>
            <SegmentedControl
              segments={[...SCHEMES]}
              selectedIndex={SCHEMES.indexOf(scheme)}
              onChange={(index) => {
                setScheme(SCHEMES[index]!);
                setColorScheme(SCHEMES[index]!);
              }}
            />
            <View layout={{ flexDirection: "row", alignItems: "center", gap: 24 }}>
              <BadgedBox badge={<Badge text={3} />}>
                <View layout={{ width: 32, height: 32 }} style={{ background: "#9E9E9E", cornerRadius: 6 }} />
              </BadgedBox>
              <BadgedBox badge={<Badge />}>
                <View layout={{ width: 32, height: 32 }} style={{ background: "#9E9E9E", cornerRadius: 6 }} />
              </BadgedBox>
              <Badge text="New" />
            </View>
            <Card onPress={() => setLast("card")}>
              <View layout={{ padding: 16 }}>
                <Text>Elevated card (app theme)</Text>
              </View>
            </Card>
            <MaterialTheme
              colors={THEMED_CARD[colorScheme]}
              shapes={{ small: 2, medium: 28 }}
            >
              <Card variant="outlined">
                <View layout={{ padding: 16, gap: 8 }}>
                  <Text>Themed outlined card</Text>
                  <View layout={{ flexDirection: "row", gap: 8 }}>
                    <Chip label="Themed chip" onPress={() => setLast("chip")} />
                    <Chip label="Filter" variant="filter" selected={filter} onPress={() => setFilter((v) => !v)} />
                  </View>
                </View>
              </Card>
            </MaterialTheme>
            <View layout={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
              <Chip label="Assist" icon="ic_menu_call" />
              <Chip label="Input" variant="input" onClose={() => setLast("chip closed")} />
              <Chip label="Suggestion" variant="suggestion" />
            </View>
            <Checkbox checked={agree} onChange={setAgree} label="I agree" />
            <View layout={{ flexDirection: "row", gap: 8 }}>
              {["S", "M", "L"].map((option) => (
                <RadioButton key={option} label={option} selected={size === option} onPress={() => setSize(option)} />
              ))}
            </View>
            <View layout={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
              <ToggleButton title="Bold" checked={bold} onChange={setBold} />
              <SplitButtonLayout
                title="Save"
                menu={["Save as", "Export"]}
                onPress={() => setLast("save")}
                onMenuSelect={(index) => setLast(`menu ${index}`)}
              />
            </View>
            <Tooltip text="Tooltip from a long press">
              <Button title="Long-press me" />
            </Tooltip>
            <Surface radius={16} elevation={3} layout={{ padding: 16 }}>
              <Text>Surface with elevation 3</Text>
            </Surface>
            <Carousel items={CAROUSEL} itemWidth={180} onItemPress={(index) => setLast(`carousel ${index}`)} />
            <View layout={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
              <FloatingActionButton icon="ic_input_add" accessibilityLabel="Add" onPress={() => setLast("fab")} />
              <FloatingActionButton icon="ic_input_add" accessibilityLabel="Add" size="small" />
              <FloatingActionButton icon="ic_menu_edit" text="Compose" />
            </View>
            <FloatingActionButton icon="ic_input_add" accessibilityLabel="Add" size="large" />
            <Button
              title="Show snackbar"
              onPress={() =>
                void Snackbar.show({ message: "Message archived", action: "Undo" }).then((result) =>
                  setLast(`snackbar ${result}`),
                )
              }
            />
            <Text>{`state: agree=${agree} size=${size} bold=${bold} filter=${filter} last=${last}`}</Text>
          </VStack>
        </ScrollViewContent>
      </ScrollView>
    );
  },
});

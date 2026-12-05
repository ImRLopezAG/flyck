import { createFileRoute } from "nitro-router";
import { ScrollView, ScrollViewContent, useSafeAreaInsets } from "nitro-ui-renderer";
import { Text } from "../components/Text";
import { Platform } from "nitro-ui-core";
import {
  ActionSheet,
  Alert,
  BottomSheet,
  Button,
  DatePicker,
  DockedSearchBar,
  HStack,
  LoadingIndicator,
  Picker,
  ProgressView,
  SearchBar,
  Slider,
  Switch,
  TextField,
  Toggle,
  VStack,
} from "nitro-router/ui";
import { useState } from "react";

const SIZES = ["Small", "Medium", "Large"];

// The shared native controls, each controlled, with the last value or choice shown below it.
export const Route = createFileRoute("/controls")({
  screen: { title: "Shared controls" },
  component: function Controls() {
    const [on, setOn] = useState(true);
    const [level, setLevel] = useState(4);
    const [size, setSize] = useState(1);
    const [when, setWhen] = useState(() => new Date(Date.UTC(2026, 11, 4, 12)));
    const [name, setName] = useState("");
    const [secret, setSecret] = useState("");
    const [query, setQuery] = useState("");
    const [sheet, setSheet] = useState(false);
    const [result, setResult] = useState("none");
    // The last row clears Android's gesture bar; UIKit insets the iOS scroll view for the home indicator itself.
    const insets = useSafeAreaInsets();
    const bottom = Platform.OS === "ios" ? 0 : insets.bottom;
    return (
      <ScrollView>
        <ScrollViewContent>
          <VStack spacing={10} layout={{ padding: 16, paddingBottom: bottom + 16 }}>
            <HStack spacing={8} layout={{ alignItems: "center" }}>
              <Switch value={on} title="Switch" onChange={setOn} />
              <Toggle value={!on} title="Toggle" onChange={(next) => setOn(!next)} />
              <Text>{`switch: ${on}`}</Text>
            </HStack>
            <Slider value={level} min={0} max={10} step={1} onChange={setLevel} />
            <Text>{`slider: ${level}`}</Text>
            {/* One menu picker and one segmented control; on Android the menu picker is already Material's exposed dropdown. */}
            <Picker title="Size" options={SIZES} selectedIndex={size} onChange={setSize} />
            <Picker variant="segmented" options={SIZES} selectedIndex={size} onChange={setSize} />
            <Text>{`picker: ${SIZES[size]}`}</Text>
            <DatePicker value={when} mode="datetime" onChange={setWhen} />
            <Text>{`date: ${when.toISOString().slice(0, 16)}`}</Text>
            <HStack spacing={12} layout={{ alignItems: "center" }}>
              <ProgressView />
              <LoadingIndicator android={{ variant: "loading" }} />
            </HStack>
            <ProgressView value={level / 10} />
            <TextField value={name} placeholder="Name" onChangeText={setName} />
            <TextField value={secret} placeholder="Password" secure onChangeText={setSecret} />
            <Text>{`text: ${name} / ${secret.length} hidden`}</Text>
            <SearchBar value={query} placeholder="Search" onChangeText={setQuery} />
            <DockedSearchBar value={query} placeholder="Docked search" docked onChangeText={setQuery} />
            <Text>{`search: ${query}`}</Text>
            <HStack spacing={8}>
              <Button
                title="Alert"
                onPress={() =>
                  void Alert.show({
                    title: "Delete note?",
                    message: "This cannot be undone.",
                    actions: [
                      { title: "Cancel", role: "cancel" },
                      { title: "Delete", role: "destructive" },
                    ],
                  }).then((action) => setResult(`alert ${action?.title ?? "dismissed"}`))
                }
              />
              <Button
                title="Sheet"
                onPress={() =>
                  void ActionSheet.show({
                    title: "Share",
                    actions: [{ title: "Copy link" }, { title: "Mail" }, { title: "Cancel", role: "cancel" }],
                  }).then((action) => setResult(`actions ${action?.title ?? "dismissed"}`))
                }
              />
              <Button title="Bottom sheet" onPress={() => setSheet(true)} />
            </HStack>
            <Text>{`result: ${result}`}</Text>
            <BottomSheet
              open={sheet}
              onDismiss={() => {
                setSheet(false);
                setResult("bottom sheet dismissed");
              }}
            >
              <VStack spacing={12}>
                <Text>A native bottom sheet</Text>
                <Button
                  title="Close"
                  onPress={() => {
                    setSheet(false);
                    setResult("bottom sheet closed");
                  }}
                />
              </VStack>
            </BottomSheet>
          </VStack>
        </ScrollViewContent>
      </ScrollView>
    );
  },
});

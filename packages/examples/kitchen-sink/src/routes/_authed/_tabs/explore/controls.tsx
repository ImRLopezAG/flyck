import { createFileRoute } from "nitro-router";
import {
  DatePicker,
  HStack,
  Menu,
  Picker,
  ProgressView,
  SegmentedControl,
  Slider,
  Switch,
  TextField,
  VStack,
} from "nitro-router/ui";
import { Text } from "../../../../components/Text";
import { useState } from "react";
import { Screen } from "../../../../components/Screen";

const SIZES = ["Small", "Medium", "Large"];

// Shared native controls: UIKit on iOS, Material on Android, the same props on both.
export const Route = createFileRoute("/_authed/_tabs/explore/controls")({
  screen: { title: "Controls" },
  component: function Controls() {
    const [notify, setNotify] = useState(true);
    const [volume, setVolume] = useState(6);
    const [size, setSize] = useState(1);
    const [range, setRange] = useState(0);
    const [when, setWhen] = useState(() => new Date());
    const [name, setName] = useState("");
    return (
      <Screen>
        <VStack spacing={12}>
          <HStack spacing={8} layout={{ alignItems: "center" }}>
            <Switch value={notify} title="Notifications" onChange={setNotify} />
          </HStack>
          <Text>{`Volume ${volume}`}</Text>
          <Slider value={volume} min={0} max={10} step={1} onChange={setVolume} />
          <ProgressView value={volume / 10} />
          <Picker title="Size" options={SIZES} selectedIndex={size} onChange={setSize} />
          <SegmentedControl segments={["Day", "Week", "Month"]} selectedIndex={range} onChange={setRange} />
          <DatePicker value={when} onChange={setWhen} />
          <TextField value={name} placeholder="Your name" onChangeText={setName} />
          <Menu
            title="Jump to…"
            icon="chevron.down"
            items={[
              { title: "Note 1", to: "/notes/$id", params: { id: "1" } },
              { title: "Note 42", to: "/notes/$id", params: { id: "42" } },
            ]}
          />
          <Text>{`${SIZES[size]} · ${["Day", "Week", "Month"][range]} · ${when.toDateString()} · ${name || "no name"}`}</Text>
        </VStack>
      </Screen>
    );
  },
});

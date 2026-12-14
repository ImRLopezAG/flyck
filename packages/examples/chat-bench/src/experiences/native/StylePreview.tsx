import { useState, type ComponentType } from "react";
import { SegmentedControl } from "@flyck/ui";
import { View } from "nitro-ui-renderer";
import { Entrance, feedback } from "./Feedback";

export function StylePreview({ tailwind, stylex }: { tailwind: ComponentType; stylex: ComponentType }) {
  const [index, select] = useState(0);
  const Screen = index === 0 ? tailwind : stylex;
  return (
    <View layout={{ flex: 1 }}>
      <SegmentedControl
        layout={{ marginHorizontal: 16, marginVertical: 8 }}
        segments={["Tailwind", "StyleX"]}
        selectedIndex={index}
        onChange={(value) => {
          select(value);
          feedback("select");
        }}
      />
      <Entrance key={index} preset="fade">
        <Screen />
      </Entrance>
    </View>
  );
}

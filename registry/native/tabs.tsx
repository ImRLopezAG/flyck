import { useState, type ReactNode } from "react";
import { SegmentedControl } from "@flyck/ui";
import { Motion, motionPresets } from "flyck/motion";
import { Stack } from "./layout";

export type TabItem = { id: string; title: string; render: () => ReactNode };

export function Tabs({
  items,
  value,
  defaultValue,
  onValueChange,
  disabled,
}: {
  items: readonly TabItem[];
  value?: string;
  defaultValue?: string;
  onValueChange?: (id: string) => void;
  disabled?: boolean;
}) {
  const [local, setLocal] = useState(defaultValue ?? items[0]?.id);
  const selectedIndex = Math.max(
    0,
    items.findIndex((item) => item.id === (value ?? local)),
  );
  const selected = items[selectedIndex];
  if (!selected) return null;
  return (
    <Stack>
      <SegmentedControl
        segments={items.map((item) => item.title)}
        selectedIndex={selectedIndex}
        disabled={disabled}
        layout={{ minHeight: 44, alignSelf: "stretch" }}
        onChange={(index) => {
          const next = items[index];
          if (!next || disabled || next.id === selected.id) return;
          if (value === undefined) setLocal(next.id);
          onValueChange?.(next.id);
        }}
      />
      <Motion.View key={selected.id} {...motionPresets.fade}>
        {selected.render()}
      </Motion.View>
    </Stack>
  );
}

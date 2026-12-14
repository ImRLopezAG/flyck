import { Slider, useAdaptiveLayout } from "@flyck/ui";
import { useScaledFontSize } from "flyck/kit";
import { Text } from "nitro-ui-renderer";
import { useState, type ReactNode } from "react";
import { Stack, Row } from "./layout";
import { useColors } from "./theme";

export interface ResizableProps {
  first: ReactNode;
  second: ReactNode;
  /** First pane's percentage of usable space. */
  size?: number;
  defaultSize?: number;
  onSizeChange?: (percent: number) => void;
  min?: number;
  max?: number;
  stacked?: boolean;
  label?: string;
}
export function Resizable({
  first,
  second,
  size,
  defaultSize = 50,
  onSizeChange,
  min = 20,
  max = 80,
  stacked,
  label = "First pane",
}: ResizableProps) {
  const [local, setLocal] = useState(defaultSize);
  const colors = useColors();
  const scale = useScaledFontSize();
  const { expanded } = useAdaptiveLayout();
  if (!(min > 0 && max < 100 && min < max)) throw new RangeError("Expected 0 < min < max < 100");
  const clamp = (value: number) => Math.max(min, Math.min(max, Number.isFinite(value) ? value : 50));
  const percent = clamp(size ?? local);
  const vertical = stacked ?? !expanded;
  return (
    <Stack layout={{ flex: 1 }}>
      <Stack
        layout={{ flex: 1, flexDirection: vertical ? "column" : "row", gap: 1 }}
        style={{ background: colors.border }}
      >
        <Stack layout={{ flex: percent, overflow: "hidden" }} style={{ background: colors.background }}>
          {first}
        </Stack>
        <Stack layout={{ flex: 100 - percent, overflow: "hidden" }} style={{ background: colors.background }}>
          {second}
        </Stack>
      </Stack>
      <Row layout={{ flexWrap: "wrap" }}>
        <Text
          iosRenderer="label"
          color={colors.foreground}
          fontSize={scale(14)}
        >{`${label} ${Math.round(percent)}%`}</Text>
        <Slider
          layout={{ flex: 1, minWidth: 100, minHeight: 44 }}
          min={min}
          max={max}
          value={percent}
          onChange={(next) => {
            const value = clamp(next);
            if (size === undefined) setLocal(value);
            onSizeChange?.(value);
          }}
        />
      </Row>
    </Stack>
  );
}

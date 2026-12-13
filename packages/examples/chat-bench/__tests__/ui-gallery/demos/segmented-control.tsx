import { SegmentedControl, VStack } from "@flyck/ui";
import { useState } from "react";

export function SegmentedControlDemo() {
  const [range, setRange] = useState(1);
  const [view, setView] = useState(0);
  return (
    <VStack spacing={16}>
      <SegmentedControl segments={["Day", "Week", "Month"]} selectedIndex={range} onChange={setRange} />
      <SegmentedControl segments={["List", "Grid"]} selectedIndex={view} onChange={setView} />
    </VStack>
  );
}

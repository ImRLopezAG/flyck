import { ToggleButton } from "@flyck/ui/android";
import { HStack } from "@flyck/ui";
import { useState } from "react";

export function ToggleButtonDemo() {
  const [bold, setBold] = useState(true);
  const [italic, setItalic] = useState(false);
  return (
    <HStack spacing={8}>
      <ToggleButton title="Bold" icon="format_bold" checked={bold} onChange={setBold} />
      <ToggleButton title="Italic" icon="format_italic" checked={italic} onChange={setItalic} />
    </HStack>
  );
}

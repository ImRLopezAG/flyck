import { Collapsible } from "@flyck/ui";
import { Text } from "nitro-ui-renderer";
import { useState } from "react";

export function CollapsibleDemo() {
  const [expanded, setExpanded] = useState(true);
  return (
    <Collapsible title="Advanced" expanded={expanded} onExpandedChange={setExpanded}>
      <Text>Proxy, DNS and certificate settings.</Text>
    </Collapsible>
  );
}

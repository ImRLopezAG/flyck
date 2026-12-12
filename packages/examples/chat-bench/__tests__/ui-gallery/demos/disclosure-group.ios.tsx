import { DisclosureGroup } from "@flyck/ui/ios";
import { Text } from "nitro-ui-renderer";
import { useState } from "react";

export function DisclosureGroupDemo() {
  const [expanded, setExpanded] = useState(true);
  return (
    <DisclosureGroup title="Advanced" expanded={expanded} onExpandedChange={setExpanded}>
      <Text>Proxy, DNS and certificate settings.</Text>
    </DisclosureGroup>
  );
}

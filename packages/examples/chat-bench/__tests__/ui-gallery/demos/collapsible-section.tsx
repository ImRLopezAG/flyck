import { CollapsibleSection, Form, ListItem } from "@flyck/ui";
import { useState } from "react";

export function CollapsibleSectionDemo() {
  const [recent, setRecent] = useState(true);
  const [viewed, setViewed] = useState(false);
  return (
    <Form>
      <CollapsibleSection title="Recent" expanded={recent} onToggle={setRecent}>
        <ListItem title="Maya Torres" subtitle="Today, 08:57" />
        <ListItem title="Sam Lee" subtitle="Yesterday, 21:10" />
      </CollapsibleSection>
      <CollapsibleSection title="Viewed" expanded={viewed} onToggle={setViewed}>
        <ListItem title="Alex Kim" subtitle="Monday" />
      </CollapsibleSection>
    </Form>
  );
}

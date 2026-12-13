import { Form, ListItem, Section, Switch } from "@flyck/ui";
import { useState } from "react";

export function ListItemDemo() {
  const [wifi, setWifi] = useState(true);
  return (
    <Form>
      <Section>
        <ListItem title="Wi-Fi" icon="wifi" trailing={<Switch value={wifi} onChange={setWifi} />} />
        <ListItem title="Bluetooth" icon="dot.radiowaves.left.and.right" trailing="On" disclosure onPress={() => {}} />
        <ListItem title="Maya Torres" subtitle="Outgoing · 08:57" icon="phone.arrow.up.right" />
        <ListItem title="Buy milk" dimmed strikethrough accessibilityState="checked" />
      </Section>
    </Form>
  );
}

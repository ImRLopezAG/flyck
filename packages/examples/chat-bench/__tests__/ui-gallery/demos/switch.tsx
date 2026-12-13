import { Form, ListItem, Section, Switch } from "@flyck/ui";
import { useState } from "react";

export function SwitchDemo() {
  const [airplane, setAirplane] = useState(false);
  const [wifi, setWifi] = useState(true);
  return (
    <Form>
      <Section>
        <ListItem title="Airplane mode" trailing={<Switch value={airplane} onChange={setAirplane} />} />
        <ListItem title="Wi-Fi" trailing={<Switch value={wifi} onChange={setWifi} />} />
        <ListItem title="Bluetooth" trailing={<Switch value disabled />} />
      </Section>
    </Form>
  );
}

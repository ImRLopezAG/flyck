import { Form, ListItem, Section, Switch } from "@flyck/ui";
import { useState } from "react";

export function FormDemo() {
  const [notifications, setNotifications] = useState(true);
  return (
    <Form>
      <Section header="Account">
        <ListItem title="Profile" icon="person.crop.circle" disclosure onPress={() => {}} />
        <ListItem title="Privacy" icon="hand.raised" disclosure onPress={() => {}} />
      </Section>
      <Section header="Notifications" footer="Badges and sounds follow the system settings.">
        <ListItem title="Message previews" trailing={<Switch value={notifications} onChange={setNotifications} />} />
        <ListItem title="Language" trailing="English" />
      </Section>
    </Form>
  );
}

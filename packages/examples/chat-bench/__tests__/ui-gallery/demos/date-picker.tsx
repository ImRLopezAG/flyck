import { DatePicker, Form, ListItem, Section } from "@flyck/ui";
import { useState } from "react";

export function DatePickerDemo() {
  const [date, setDate] = useState(new Date(2026, 11, 11, 9, 30));
  return (
    <Form>
      <Section header="Reminder">
        <ListItem title="Date" trailing={<DatePicker value={date} onChange={setDate} />} />
        <ListItem title="Time" trailing={<DatePicker value={date} onChange={setDate} mode="time" />} />
      </Section>
    </Form>
  );
}

import { Checkbox, Form, Section } from "@flyck/ui";
import { useState } from "react";

export function CheckboxDemo() {
  const [terms, setTerms] = useState(true);
  const [news, setNews] = useState(false);
  return (
    <Form>
      <Section header="Notifications">
        <Checkbox label="I accept the terms" checked={terms} onChange={setTerms} />
        <Checkbox label="Send me news" checked={news} onChange={setNews} />
        <Checkbox label="Unavailable" checked={false} disabled />
      </Section>
    </Form>
  );
}

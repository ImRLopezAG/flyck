import { ColorPicker } from "@flyck/ui/ios";
import { Form, ListItem, Section } from "@flyck/ui";
import { useState } from "react";

export function ColorPickerDemo() {
  const [accent, setAccent] = useState("#4F46E5");
  return (
    <Form>
      <Section header="Appearance">
        <ListItem title="Accent colour" trailing={<ColorPicker value={accent} onChange={setAccent} title="Accent" />} />
      </Section>
    </Form>
  );
}

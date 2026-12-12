import { Form, ListItem, Picker, Section } from "@flyck/ui";
import { useState } from "react";

const sizes = ["Small", "Medium", "Large"];

export function PickerDemo() {
  const [size, setSize] = useState(1);
  const [weight, setWeight] = useState(0);
  return (
    <Form>
      <Section header="Text">
        <ListItem
          title="Size"
          trailing={<Picker title="Size" options={sizes} selectedIndex={size} onChange={setSize} />}
        />
      </Section>
      <Section header="Weight" footer='variant="segmented" shows the options side by side.'>
        <ListItem
          title="Weight"
          field={
            <Picker variant="segmented" options={["Regular", "Bold"]} selectedIndex={weight} onChange={setWeight} />
          }
        />
      </Section>
    </Form>
  );
}

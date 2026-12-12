import { Form, RadioGroup } from "@flyck/ui";
import { useState } from "react";

const plans = ["Monthly", "Yearly", "Lifetime"];

export function RadioGroupDemo() {
  const [plan, setPlan] = useState(1);
  return (
    <Form>
      <RadioGroup title="Plan" options={plans} selectedIndex={plan} onChange={setPlan} />
    </Form>
  );
}

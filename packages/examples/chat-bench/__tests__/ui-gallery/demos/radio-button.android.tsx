import { RadioButton } from "@flyck/ui/android";
import { VStack } from "@flyck/ui";
import { useState } from "react";

const plans = ["Monthly", "Yearly", "Lifetime"];

export function RadioButtonDemo() {
  const [plan, setPlan] = useState("Yearly");
  return (
    <VStack spacing={4}>
      {plans.map((name) => (
        <RadioButton key={name} label={name} selected={plan === name} onPress={() => setPlan(name)} />
      ))}
    </VStack>
  );
}

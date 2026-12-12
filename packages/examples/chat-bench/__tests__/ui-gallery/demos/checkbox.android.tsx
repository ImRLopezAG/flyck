import { Checkbox } from "@flyck/ui/android";
import { VStack } from "@flyck/ui";
import { useState } from "react";

export function CheckboxDemo() {
  const [terms, setTerms] = useState(true);
  const [news, setNews] = useState(false);
  return (
    <VStack spacing={4}>
      <Checkbox label="I accept the terms" checked={terms} onChange={setTerms} />
      <Checkbox label="Send me news" checked={news} onChange={setNews} />
      <Checkbox label="Unavailable" checked={false} disabled />
    </VStack>
  );
}

import { ControlGroup } from "@flyck/ui/ios";
import { Button } from "@flyck/ui";

export function ControlGroupDemo() {
  return (
    <ControlGroup>
      <Button title="Bold" icon="bold" iconOnly />
      <Button title="Italic" icon="italic" iconOnly />
      <Button title="Underline" icon="underline" iconOnly />
    </ControlGroup>
  );
}

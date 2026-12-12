import { Button, ButtonGroup } from "@flyck/ui";

export function ButtonGroupDemo() {
  return (
    <ButtonGroup>
      <Button title="Bold" icon="bold" android={{ icon: "format_bold" }} iconOnly />
      <Button title="Italic" icon="italic" android={{ icon: "format_italic" }} iconOnly />
      <Button title="More" icon="ellipsis" android={{ icon: "more_vert" }} iconOnly />
    </ButtonGroup>
  );
}

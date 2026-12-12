import { Button, IconButton, VStack } from "@flyck/ui";

export function ButtonDemo() {
  return (
    <VStack spacing={12}>
      <Button title="Continue" ios={{ variant: "prominent" }} android={{ variant: "filled" }} />
      <Button title="Add to list" icon="plus" ios={{ variant: "bordered" }} android={{ variant: "tonal" }} />
      <Button title="Outlined" ios={{ variant: "bordered" }} android={{ variant: "outlined" }} />
      <Button title="Delete" role="destructive" ios={{ variant: "plain" }} android={{ variant: "text" }} />
      <Button title="Saving" loading disabled />
      <IconButton title="Share" icon="square.and.arrow.up" />
    </VStack>
  );
}

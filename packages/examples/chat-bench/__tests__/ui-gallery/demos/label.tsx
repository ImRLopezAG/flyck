import { Label, VStack } from "@flyck/ui";

export function LabelDemo() {
  return (
    <VStack spacing={14}>
      <Label title="Favourites" icon="star.fill" color="#F59E0B" />
      <Label title="Shared with you" icon="person.2" />
      <Label title="Recently deleted" icon="trash" />
    </VStack>
  );
}

import { HStack, Icon } from "@flyck/ui";

export function IconDemo() {
  return (
    <HStack spacing={20}>
      <Icon icon="star.fill" size={28} color="#F59E0B" accessibilityLabel="Starred" />
      <Icon icon="heart.fill" size={28} color="#EF4444" />
      <Icon icon="bell" size={28} />
      <Icon icon={{ ios: "gearshape", android: "settings" }} size={28} />
    </HStack>
  );
}

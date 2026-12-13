import { Badge, Badged, HStack, Icon } from "@flyck/ui";

export function BadgeDemo() {
  return (
    <HStack spacing={32}>
      <Badged badge={<Badge />}>
        <Icon icon={{ ios: "bell", android: "notifications" }} size={28} />
      </Badged>
      <Badged badge={<Badge text={8} />}>
        <Icon icon={{ ios: "envelope", android: "mail" }} size={28} />
      </Badged>
      <Badged badge={<Badge text="99+" />}>
        <Icon icon={{ ios: "bubble.left", android: "chat" }} size={28} />
      </Badged>
    </HStack>
  );
}

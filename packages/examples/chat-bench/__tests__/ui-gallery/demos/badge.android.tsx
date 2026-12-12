import { Badge, BadgedBox } from "@flyck/ui/android";
import { HStack, Icon } from "@flyck/ui";

export function BadgeDemo() {
  return (
    <HStack spacing={32}>
      <BadgedBox badge={<Badge />}>
        <Icon icon="notifications" size={28} />
      </BadgedBox>
      <BadgedBox badge={<Badge text={8} />}>
        <Icon icon="mail" size={28} />
      </BadgedBox>
      <BadgedBox badge={<Badge text="99+" />}>
        <Icon icon="chat" size={28} />
      </BadgedBox>
    </HStack>
  );
}

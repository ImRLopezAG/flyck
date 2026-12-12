import { HStack, SegmentedRing } from "@flyck/ui";
import { View } from "nitro-ui-renderer";

function Avatar({ color }: { color: string }) {
  return <View layout={{ width: 48, height: 48 }} style={{ background: color, cornerRadius: 24 }} />;
}

export function SegmentedRingDemo() {
  return (
    <HStack spacing={20}>
      <SegmentedRing size={56} segments={[false]} color="#25D366" seenColor="#C7C7CC">
        <Avatar color="#F59E0B" />
      </SegmentedRing>
      <SegmentedRing size={56} segments={[true, false, false]} color="#25D366" seenColor="#C7C7CC">
        <Avatar color="#6366F1" />
      </SegmentedRing>
      <SegmentedRing size={56} segments={[true, true, true, true, true]} color="#25D366" seenColor="#C7C7CC">
        <Avatar color="#EC4899" />
      </SegmentedRing>
    </HStack>
  );
}

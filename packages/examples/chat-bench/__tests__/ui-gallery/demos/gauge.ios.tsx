import { Gauge } from "@flyck/ui/ios";
import { HStack, VStack } from "@flyck/ui";

export function GaugeDemo() {
  return (
    <VStack spacing={24}>
      <Gauge value={0.4} label="Storage" />
      <HStack spacing={24}>
        <Gauge value={72} min={0} max={100} label="Battery" gaugeStyle="circular" />
        <Gauge value={0.9} label="CPU" gaugeStyle="circular" />
      </HStack>
    </VStack>
  );
}

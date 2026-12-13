import { ProgressView, VStack } from "@flyck/ui";

export function ProgressViewDemo() {
  return (
    <VStack spacing={24}>
      <ProgressView value={0.35} />
      <ProgressView value={0.8} color="#10B981" />
      <ProgressView />
      <ProgressView android={{ variant: "loading" }} />
    </VStack>
  );
}

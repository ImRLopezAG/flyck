import { HStack, Spacer, VStack, ZStack } from "@flyck/ui";
import { Text, View } from "nitro-ui-renderer";

function Tile({ color, label }: { color: string; label: string }) {
  return (
    <View
      layout={{ width: 64, height: 64, alignItems: "center", justifyContent: "center" }}
      style={{ background: color, cornerRadius: 14 }}
    >
      <Text color="#FFFFFF">{label}</Text>
    </View>
  );
}

export function StacksDemo() {
  return (
    <VStack spacing={16}>
      <HStack spacing={8}>
        <Tile color="#4F46E5" label="A" />
        <Tile color="#0EA5E9" label="B" />
        <Spacer />
        <Tile color="#10B981" label="C" />
      </HStack>
      <ZStack>
        <View layout={{ height: 96 }} style={{ background: "#F59E0B", cornerRadius: 20 }} />
        <View layout={{ padding: 16 }}>
          <Text fontSize={20} color="#FFFFFF">
            Layered with ZStack
          </Text>
        </View>
      </ZStack>
    </VStack>
  );
}

import { ScrollView, VStack } from "@flyck/ui";
import { ScrollViewContent, Text, View } from "nitro-ui-renderer";

export function ScrollViewDemo() {
  return (
    <ScrollView onRefresh={() => new Promise<void>((resolve) => setTimeout(resolve, 1000))} layout={{ flex: 1 }}>
      <ScrollViewContent>
        <VStack spacing={12} layout={{ padding: 16 }}>
          {Array.from({ length: 12 }, (_, index) => (
            <View key={index} layout={{ height: 64, padding: 16 }} style={{ background: "#8881", cornerRadius: 14 }}>
              <Text fontSize={17}>{`Card ${index + 1}`}</Text>
            </View>
          ))}
        </VStack>
      </ScrollViewContent>
    </ScrollView>
  );
}

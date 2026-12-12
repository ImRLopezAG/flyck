import { List } from "@flyck/ui";
import { Text, View } from "nitro-ui-renderer";

const people = Array.from({ length: 200 }, (_, index) => ({ id: String(index), name: `Contact ${index + 1}` }));

export function ListDemo() {
  return (
    <List
      data={people}
      keyExtractor={(person) => person.id}
      renderItem={({ item }) => (
        <View layout={{ height: 52, paddingHorizontal: 16, justifyContent: "center" }}>
          <Text fontSize={17}>{item.name}</Text>
        </View>
      )}
      layout={{ flex: 1 }}
    />
  );
}

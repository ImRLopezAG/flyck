import { createFileRoute } from "nitro-router";
import { ScrollView, ScrollViewContent, View } from "nitro-ui-renderer";
import { Text } from "../../components/Text";

// A pushed screen whose back button reads "Lab", set by the screen above with headerBackTitle.
export const Route = createFileRoute("/native-bars/detail")({
  screen: { title: "Detail", headerLargeTitle: true },
  component: () => (
    <ScrollView>
      <ScrollViewContent>
        <View layout={{ padding: 16, gap: 12 }}>
          {Array.from({ length: 40 }, (_, index) => (
            <Text key={index}>{`Detail row ${index + 1}`}</Text>
          ))}
        </View>
      </ScrollViewContent>
    </ScrollView>
  ),
});

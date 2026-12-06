import { createFileRoute, useNavigate } from "nitro-router";
import { ScrollView, ScrollViewContent, View } from "nitro-ui-renderer";
import { Text } from "../../components/Text";
import { Button } from "../../components/Button";

// Native bars, transitions and modals: a long list that scrolls under the bar, leading items
// beside Back, grouped trailing items with a prominent one, and each kind of modal.
export const Route = createFileRoute("/native-bars/")({
  screen: {
    title: "Native bars",
    headerBackTitle: "Lab",
    headerLeftItems: [
      {
        title: "Filter",
        icon: "line.3.horizontal.decrease",
        android: { icon: "ic_filter_list" },
      },
    ],
    headerRightItems: [
      { title: "Bold", icon: "bold", android: { icon: "ic_format_bold" }, group: "format" },
      { title: "Italic", icon: "italic", android: { icon: "ic_format_italic" }, group: "format" },
      { title: "Done", style: "prominent" },
    ],
  },
  component: function NativeBars() {
    const navigate = useNavigate();
    return (
      <ScrollView>
        <ScrollViewContent>
          <View layout={{ padding: 16, gap: 12 }}>
            <Button label="Push a screen" onPress={() => void navigate({ to: "/native-bars/detail" })} />
            <Button label="Full-screen form" onPress={() => void navigate({ to: "/native-bars/full" })} />
            <Button label="Modal" onPress={() => void navigate({ to: "/native-bars/modal" })} />
            <Button label="Medium and large sheet" onPress={() => void navigate({ to: "/native-bars/sheet" })} />
            {Array.from({ length: 40 }, (_, index) => (
              <Text key={index}>{`Row ${index + 1}`}</Text>
            ))}
          </View>
        </ScrollViewContent>
      </ScrollView>
    );
  },
});

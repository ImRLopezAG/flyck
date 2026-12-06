import { createFileRoute, useTheme } from "nitro-router";
import { stylex } from "nitro-router/style";
import { View } from "nitro-ui-renderer";
import { Text } from "../components/Text";
import { Screen } from "../components/Screen";

const s = stylex.create({
  card: {
    padding: 16,
    borderRadius: 14,
    backgroundColor: { default: "#fde68a", "@media (prefers-color-scheme: dark)": "#7c2d12" },
    transform: { default: null, ":active": "scale(0.95)" },
    transitionProperty: "transform",
    transitionDuration: "150ms",
  },
});

// Device checks for the styling front ends: AE32 (Tailwind card), AE33 (platform variant), AE34 (StyleX
// card), AE35 (unsupported class warning) and an explicit style prop winning over class colours.
export const Route = createFileRoute("/style-lab")({
  screen: { title: "Style lab" },
  component: function StyleLab() {
    const { colorScheme } = useTheme();
    return (
      <Screen>
        <Text>{`scheme: ${colorScheme}`}</Text>
        <Text className="text-lg font-semibold ios:font-medium">AE33 title</Text>
        <View className="p-4 rounded-card bg-card dark:bg-zinc-900 active:scale-95 transition-transform">
          <Text className="text-white">AE32 Tailwind card</Text>
        </View>
        <View {...stylex.props(s.card)}>
          <Text>AE34 StyleX card</Text>
        </View>
        <View className="p-4 rounded-card bg-card dark:bg-zinc-900" style={{ background: 0x16a34aff }}>
          <Text className="text-white">Style prop card</Text>
        </View>
        <View className="grid grid-cols-2" />
      </Screen>
    );
  },
});

import { createFileRoute, useTheme } from "nitro-router";
import { stylex } from "nitro-router/style";
import { Button } from "nitro-router/ui";
import { View } from "nitro-ui-renderer";
import { Text } from "../components/Text";
import { Screen } from "../components/Screen";

// The same card in StyleX, reading the theme's colours as CSS variables.
const s = stylex.create({
  card: {
    padding: 16,
    borderRadius: 12,
    backgroundColor: "var(--color-theme-card)",
    borderWidth: 1,
    borderColor: "var(--color-theme-border)",
  },
  title: { color: "var(--color-theme-text)", fontSize: 18, fontWeight: 600 },
  accent: { color: "var(--color-theme-primary)" },
});

// Theme colours from src/theme.ts as Tailwind classes and StyleX variables; both cards should look the
// same and follow the colour scheme, with iOS system colours and Android Material roles kept native.
export const Route = createFileRoute("/style-theme-lab")({
  screen: { title: "Style theme lab" },
  component: function StyleThemeLab() {
    const { colorScheme, setColorScheme } = useTheme();
    return (
      <Screen>
        <Text>{`scheme: ${colorScheme}`}</Text>
        <Button
          title={colorScheme === "dark" ? "Use light" : "Use dark"}
          onPress={() => setColorScheme(colorScheme === "dark" ? "light" : "dark")}
        />
        <View className="p-4 rounded-xl bg-theme-card border border-theme-border">
          <Text className="text-lg font-semibold text-theme-text">Tailwind card</Text>
          <Text className="text-theme-primary">primary</Text>
        </View>
        <View {...stylex.props(s.card)}>
          <Text {...stylex.props(s.title)}>StyleX card</Text>
          <Text {...stylex.props(s.accent)}>primary</Text>
        </View>
        <Button title="Button with className" className="mt-2 rounded-xl bg-theme-primary" />
        <View className="p-4 rounded-xl bg-theme-card" style={{ background: 0x16a34aff }}>
          <Text className="text-white">Style prop wins</Text>
        </View>
      </Screen>
    );
  },
});

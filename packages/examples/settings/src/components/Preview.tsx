import { stylex } from "nitro-router/style";
import { Button } from "nitro-router/ui";
import { Text, View } from "nitro-ui-renderer";

// The same preview card twice: with Tailwind classes and with StyleX. Both read the theme's colours
// as `--color-theme-*` variables, so they look alike and follow the colour scheme.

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

/** The preview with Tailwind classes. */
export function TailwindPreview({ title, accent }: { title: string; accent: string }) {
  return (
    <View className="p-4 rounded-xl bg-theme-card border border-theme-border">
      <Text className="text-lg font-semibold text-theme-text">{title}</Text>
      <Text className="text-theme-primary">{accent}</Text>
      <Button title={accent} ios={{ variant: "prominent" }} className="mt-2 rounded-xl bg-theme-primary" />
    </View>
  );
}

/** The same preview with StyleX. */
export function StyleXPreview({ title, accent }: { title: string; accent: string }) {
  return (
    <View {...stylex.props(s.card)}>
      <Text {...stylex.props(s.title)}>{title}</Text>
      <Text {...stylex.props(s.accent)}>{accent}</Text>
      <Button title={accent} ios={{ variant: "prominent" }} className="mt-2 rounded-xl bg-theme-primary" />
    </View>
  );
}

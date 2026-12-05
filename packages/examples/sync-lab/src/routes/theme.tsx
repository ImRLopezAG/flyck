import { createFileRoute, useTheme, type ColorSchemePreference } from "nitro-router";
import { Button, HStack, SegmentedControl, VStack } from "nitro-router/ui";
import { View } from "nitro-ui-renderer";
import { Text } from "../components/Text";
import { Screen } from "../components/Screen";

const CHOICES: ColorSchemePreference[] = ["system", "light", "dark"];

/** A colour as `#rrggbb` text, from the theme's 0xRRGGBBAA number or CSS string. */
const hex = (color: string | number) =>
  typeof color === "string" ? color : `#${(color >>> 8).toString(16).padStart(6, "0")}`;

// The app theme: its colours as swatches, its typed tokens, and the persisted colour scheme choice.
export const Route = createFileRoute("/theme")({
  screen: ({ theme }) => ({ title: theme === undefined ? "Theme" : `Theme (${theme.colorScheme})` }),
  component: function ThemeLab() {
    const { colors, tokens, colorScheme, setColorScheme } = useTheme();
    return (
      <Screen>
        <VStack spacing={tokens.spacing.md}>
          <Text>{`scheme: ${colorScheme}`}</Text>
          <SegmentedControl
            segments={CHOICES}
            selectedIndex={CHOICES.indexOf(colorScheme)}
            onChange={(index) => setColorScheme(CHOICES[index]!)}
          />
          <HStack spacing={tokens.spacing.sm}>
            {CHOICES.map((choice) => (
              <Button key={choice} title={choice} onPress={() => setColorScheme(choice)} />
            ))}
          </HStack>
          {Object.entries(colors).map(([name, color]) => (
            <HStack key={name} spacing={tokens.spacing.sm}>
              <View
                layout={{ width: 28, height: 28 }}
                style={{ background: color, cornerRadius: tokens.radius.card / 2 }}
              />
              <Text>{`${name} ${hex(color)}`}</Text>
            </HStack>
          ))}
          <Text>{`tokens: spacing.md ${tokens.spacing.md}, radius.card ${tokens.radius.card}`}</Text>
        </VStack>
      </Screen>
    );
  },
});

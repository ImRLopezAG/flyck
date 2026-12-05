import { createFileRoute, useAccessibility, useScaledFontSize } from "nitro-router";
import { Button, IconButton, Switch, VStack } from "nitro-router/ui";
import { Text } from "../components/Text";
import { Screen } from "../components/Screen";

// Each accessibility behaviour on one screen: the live settings, text held to a font scale cap,
// the push and sheet that move screen reader focus (and fade with reduced motion), and controls
// the devtools accessibility panel flags.
export const Route = createFileRoute("/a11y-lab")({
  screen: { title: "Accessibility lab" },
  a11y: { maxFontScale: 1.6 },
  component: function A11yLab() {
    const { screenReader, reduceMotion, boldText, fontScale } = useAccessibility();
    const scaled = useScaledFontSize();
    return (
      <Screen>
        <VStack spacing={8}>
          <Text>{`screenReader: ${String(screenReader)}`}</Text>
          <Text>{`reduceMotion: ${String(reduceMotion)}`}</Text>
          <Text>{`boldText: ${String(boldText)}`}</Text>
          <Text>{`fontScale: ${fontScale.toFixed(2)}`}</Text>
          <Text fontSize={scaled(17)}>{`Capped at 1.6: ${scaled(17).toFixed(1)}`}</Text>
          <Button title="Push a screen" to="/a11y-detail" />
          <Button title="Open a sheet" to="/a11y-sheet" />
          {/* The two controls below are mistakes on purpose, for the devtools panel to flag. */}
          <IconButton icon="star" onPress={() => {}} />
          <Button title="Tiny" layout={{ width: 30, height: 30 }} onPress={() => {}} />
          <Switch value={false} title="Labelled switch" />
        </VStack>
      </Screen>
    );
  },
});

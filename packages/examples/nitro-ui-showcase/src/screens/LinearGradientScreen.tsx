import { useMemo, useState } from "react";
import { TapGestureRecognizer, View, useSafeAreaInsets, type StyleProps } from "nitro-ui-renderer";
import { Text } from "../components/Text";

type PreviewMode = "horizontal" | "vertical" | "solid" | "clear";

const cardStyle: StyleProps = { cornerRadius: 24, borderColor: 0x332244ff };
const gradientColors = [0x9360f000, 0xff6b6bff, 0x9360f0ff];
const gradientLocations = [0, 0.35, 1];

const previews: Record<PreviewMode, { label: string; style: StyleProps; next: PreviewMode }> = {
  horizontal: {
    label: "Horizontal gradient",
    style: {
      ...cardStyle,
      background: {
        type: "linear-gradient",
        colors: gradientColors,
        locations: gradientLocations,
        start: { x: 0, y: 0 },
        end: { x: 1, y: 0 },
      },
    },
    next: "vertical",
  },
  vertical: {
    label: "Vertical gradient",
    style: {
      ...cardStyle,
      background: {
        type: "linear-gradient",
        colors: gradientColors,
        locations: gradientLocations,
        start: { x: 0, y: 0 },
        end: { x: 0, y: 1 },
      },
    },
    next: "solid",
  },
  solid: {
    label: "Solid background",
    style: { ...cardStyle, background: 0xff6b6bff },
    next: "clear",
  },
  clear: {
    label: "No background",
    style: cardStyle,
    next: "horizontal",
  },
};

export function LinearGradientScreen() {
  const insets = useSafeAreaInsets();
  const [mode, setMode] = useState<PreviewMode>("horizontal");
  const preview = previews[mode];
  const cycleBackground = useMemo(() => {
    const gesture = new TapGestureRecognizer();
    gesture.onTap = () => setMode((current) => previews[current].next);
    return [gesture];
  }, []);

  return (
    <View layout={{ flex: 1, paddingTop: insets.top + 20, paddingHorizontal: 20 }}>
      <Text layout={{ marginBottom: 12 }}>Tap to change the background.</Text>
      <View style={{ background: 0xffd166ff, cornerRadius: 24 }}>
        <View
          layout={{ height: 180, borderWidth: 3, alignItems: "center", justifyContent: "center" }}
          style={preview.style}
          gestureRecognizers={cycleBackground}
        >
          <Text color="black">{preview.label}</Text>
        </View>
      </View>
    </View>
  );
}

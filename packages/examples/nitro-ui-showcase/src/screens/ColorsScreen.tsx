import type { ReactNode } from "react";
import { ScrollView, ScrollViewContent, View, useSafeAreaInsets, type ColorValue } from "nitro-ui-renderer";
import { Text } from "../components/Text";

const solidColors: { label: string; color: ColorValue }[] = [
  { label: "'red'", color: "red" },
  { label: "'#1e90ff'", color: "#1e90ff" },
  { label: "'#1e90ff80'", color: "#1e90ff80" },
  { label: "'rgb(46, 139, 87)'", color: "rgb(46, 139, 87)" },
  { label: "'rgba(255, 0, 0, 0.5)'", color: "rgba(255, 0, 0, 0.5)" },
  { label: "'hsl(280, 60%, 55%)'", color: "hsl(280, 60%, 55%)" },
  { label: "0x8a2be2ff", color: 0x8a2be2ff },
];

function Swatch({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View layout={{ flexDirection: "row", alignItems: "center", marginTop: 12 }}>
      {children}
      <Text fontSize={15} layout={{ marginLeft: 12, flex: 1 }}>
        {label}
      </Text>
    </View>
  );
}

export function ColorsScreen() {
  const insets = useSafeAreaInsets();

  return (
    <ScrollView layout={{ flex: 1 }} contentInsetAdjustmentBehavior="never">
      <ScrollViewContent layout={{ padding: 20, paddingTop: insets.top + 20, paddingBottom: insets.bottom + 20 }}>
        <Text fontSize={13} color="gray">
          Colors accept 0xRRGGBBAA numbers or CSS color strings.
        </Text>
        {solidColors.map(({ label, color }) => (
          <Swatch key={label} label={`background: ${label}`}>
            <View style={{ background: color, cornerRadius: 10 }} layout={{ width: 44, height: 44 }} />
          </Swatch>
        ))}
        <Swatch label="borderColor: 'rgba(255, 99, 71, 0.8)'">
          <View
            style={{ borderColor: "rgba(255, 99, 71, 0.8)", cornerRadius: 10 }}
            layout={{ width: 44, height: 44, borderWidth: 4 }}
          />
        </Swatch>
        <Swatch label="gradient: 'red', '#ffa500', 'hsl(240, 100%, 50%)'">
          <View
            style={{
              background: { type: "linear-gradient", colors: ["red", "#ffa500", "hsl(240, 100%, 50%)"] },
              cornerRadius: 10,
            }}
            layout={{ width: 44, height: 44 }}
          />
        </Swatch>
        <Text fontSize={20} color="seagreen" layout={{ marginTop: 16 }}>
          Text color: 'seagreen'
        </Text>
      </ScrollViewContent>
    </ScrollView>
  );
}

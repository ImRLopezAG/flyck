import { useMemo, useState } from "react";
import { Image, TapGestureRecognizer, Text, View, type BoxShadow, type ImageFilterStyle } from "nitro-ui-renderer";
import home from "../../public/icons/home.svg";

const boxShadows: BoxShadow[] = [
  { offsetX: 0, offsetY: 4, blurRadius: 12, color: "#00000040" },
  { offsetX: 0, offsetY: 0, spreadDistance: 1, color: "#35416840", inset: true },
];
const imageStyle: ImageFilterStyle = {
  filter: [{ dropShadow: { offsetX: 3, offsetY: 5, standardDeviation: 3, color: "#7360ffbb" } }],
};

export function ShadowsScreen() {
  const [enabled, setEnabled] = useState(true);
  const toggleShadows = useMemo(() => {
    const tap = new TapGestureRecognizer();
    tap.onTap = () => setEnabled((current) => !current);
    return [tap];
  }, []);

  return (
    <View layout={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 48 }}>
      <View
        layout={{ width: 168, alignItems: "center", paddingVertical: 12 }}
        gestureRecognizers={toggleShadows}
        style={{
          background: "white",
          cornerRadius: 28,
          boxShadow: enabled ? boxShadows : undefined,
        }}
      >
        <Text color="black">{enabled ? "Hide shadows" : "Show shadows"}</Text>
      </View>
      <View layout={{ alignItems: "center", gap: 12 }}>
        <Image
          image={home}
          resizeMode="contain"
          layout={{ width: 64, height: 64 }}
          style={enabled ? imageStyle : undefined}
        />
        <Text>Drop shadow</Text>
      </View>
    </View>
  );
}

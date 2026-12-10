import { useMemo, useState } from "react";
import { Image, MaskedView, TapGestureRecognizer, View, useSafeAreaInsets } from "nitro-ui-renderer";
import { Text } from "../components/Text";
import landscape from "../../public/images/landscape.png";

export function MaskedViewScreen() {
  const insets = useSafeAreaInsets();
  const [round, setRound] = useState(true);
  const toggleMask = useMemo(() => {
    const gesture = new TapGestureRecognizer();
    gesture.onTap = () => setRound((value) => !value);
    return [gesture];
  }, []);
  const radius = round ? 80 : 16;

  return (
    <View layout={{ flex: 1, paddingTop: insets.top + 20, paddingHorizontal: 20 }}>
      <Text layout={{ marginBottom: 12 }}>Tap the image to change its alpha mask.</Text>
      <MaskedView
        layout={{ width: 240, height: 180 }}
        gestureRecognizers={toggleMask}
        maskElement={
          <View layout={{ flex: 1, justifyContent: "center", alignItems: "center" }}>
            <View layout={{ width: 160, height: 160 }} style={{ background: 0x000000ff, cornerRadius: radius }} />
          </View>
        }
      >
        <Image image={landscape} resizeMode="cover" layout={{ flex: 1 }} />
      </MaskedView>
      <Text layout={{ marginTop: 24, marginBottom: 12 }}>Text can also mask multiple content views.</Text>
      <MaskedView
        layout={{ height: 48, flexDirection: "row" }}
        maskElement={
          <View layout={{ flex: 1, justifyContent: "center" }}>
            <Text>This color is visible through the letters.</Text>
          </View>
        }
      >
        <View layout={{ flex: 1 }} style={{ background: 0x9360f0ff }} />
        <View layout={{ flex: 1 }} style={{ background: 0xff6b6bff }} />
      </MaskedView>
    </View>
  );
}

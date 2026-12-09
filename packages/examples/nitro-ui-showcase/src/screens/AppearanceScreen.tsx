import { useEffect, useMemo, useState } from "react";
import {
  Appearance,
  TapGestureRecognizer,
  useColorScheme,
  View,
  type ColorSchemeName,
  type ColorSchemeOverride,
} from "nitro-ui-renderer";
import { Text } from "../components/Text";

export function AppearanceScreen() {
  const colorScheme = useColorScheme();
  const [changes, setChanges] = useState<ColorSchemeName[]>([]);
  const [readValue, setReadValue] = useState<ColorSchemeName>();
  const readGesture = useMemo(() => {
    const gesture = new TapGestureRecognizer();
    gesture.onTap = () => setReadValue(Appearance.getColorScheme());
    return gesture;
  }, []);

  useEffect(() => {
    const subscription = Appearance.addOnColorSchemeChangedListener((next) => {
      setChanges((previous) => [...previous, next]);
    });
    return subscription.remove;
  }, []);

  return (
    <View layout={{ flex: 1, justifyContent: "center", padding: 24 }}>
      <Text fontSize={22}>{`useColorScheme(): '${colorScheme}'`}</Text>
      <Text fontSize={15} layout={{ marginTop: 12 }} gestureRecognizers={[readGesture]}>
        {`Appearance.getColorScheme(): ${readValue === undefined ? "tap to read" : `'${readValue}'`}`}
      </Text>
      <Text fontSize={15} layout={{ marginTop: 12 }}>{`Change events: ${changes.join(", ") || "none"}`}</Text>
      <SetColorSchemeButton colorScheme="light" />
      <SetColorSchemeButton colorScheme="dark" />
      <SetColorSchemeButton colorScheme="auto" />
    </View>
  );
}

function SetColorSchemeButton({ colorScheme }: { colorScheme: ColorSchemeOverride }) {
  const setGesture = useMemo(() => {
    const gesture = new TapGestureRecognizer();
    gesture.onTap = () => Appearance.setColorScheme(colorScheme);
    return gesture;
  }, [colorScheme]);

  return (
    <Text fontSize={17} layout={{ marginTop: 20 }} gestureRecognizers={[setGesture]}>
      {`setColorScheme('${colorScheme}')`}
    </Text>
  );
}

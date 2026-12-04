import { useMemo, useRef } from "react";
import { TapGestureRecognizer, Text, View } from "nitro-ui-renderer";

export function Button({ label, onPress }: { label: string; onPress: () => void }) {
  // Callers pass fresh closures; keep one native recognizer and call the latest handler.
  const handler = useRef(onPress);
  handler.current = onPress;
  const gestures = useMemo(() => {
    const gesture = new TapGestureRecognizer();
    gesture.onTap = () => handler.current();
    return [gesture];
  }, []);
  return (
    <View
      gestureRecognizers={gestures}
      style={{ background: 0x2f6fedff, cornerRadius: 10 }}
      layout={{ marginTop: 10, paddingVertical: 10, paddingHorizontal: 14 }}
    >
      <Text color={0xffffffff}>{label}</Text>
    </View>
  );
}

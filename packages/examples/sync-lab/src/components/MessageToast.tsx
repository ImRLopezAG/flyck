// notifications-routing — begin
import { Text, View } from "nitro-ui-renderer";
import { Button } from "./Button";

/** A custom toast variant for the toast lab: who wrote, and a button that closes it. */
export function MessageToast({ from, dismiss }: { from: string; dismiss: () => void }) {
  return (
    <View layout={{ padding: 14, gap: 6 }}>
      <Text color={0xffffffff}>{`New message from ${from}`}</Text>
      <Button label="Close" onPress={dismiss} />
    </View>
  );
}
// notifications-routing — end

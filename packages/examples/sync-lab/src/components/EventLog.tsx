import { Text } from "nitro-ui-renderer";
import { useEventLog } from "../eventLog";

export function EventLog() {
  const lines = useEventLog();
  return <Text color={0x8e8e93ff}>{`events: ${lines.join(" · ")}`}</Text>;
}

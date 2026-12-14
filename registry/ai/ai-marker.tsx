import { View } from "nitro-ui-renderer";
import { Copy } from "./ai-common";
import { Row } from "./layout";
import { Separator } from "./separator";

export function Marker({ label, kind = "event" }: { label?: string; kind?: "system" | "unread" | "event" }) {
  return (
    <Row layout={{ justifyContent: "center", paddingVertical: 8 }}>
      {kind !== "system" && <Separator layout={{ flex: 1, alignSelf: "center" }} />}
      <View layout={{ flexShrink: 1 }}>
        <Copy muted={kind !== "unread"}>
          {label ?? (kind === "unread" ? "Unread messages" : kind === "system" ? "System note" : "Event")}
        </Copy>
      </View>
      {kind !== "system" && <Separator layout={{ flex: 1, alignSelf: "center" }} />}
    </Row>
  );
}

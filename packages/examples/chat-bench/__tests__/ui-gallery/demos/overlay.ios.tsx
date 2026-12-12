import { Overlay } from "@flyck/ui/ios";
import { Text, View } from "nitro-ui-renderer";

export function OverlayDemo() {
  return (
    <Overlay
      alignment="topTrailing"
      layout={{ width: 104, height: 104 }}
      overlay={
        <View
          layout={{ width: 28, height: 28, alignItems: "center", justifyContent: "center" }}
          style={{ background: "#EF4444", cornerRadius: 14 }}
        >
          <Text color="#FFFFFF">3</Text>
        </View>
      }
    >
      <View layout={{ width: 96, height: 96, marginTop: 8 }} style={{ background: "#4F46E5", cornerRadius: 24 }} />
    </Overlay>
  );
}

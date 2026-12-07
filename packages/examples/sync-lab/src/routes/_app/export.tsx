import { createFileRoute } from "flyck";
import { useEntitlements } from "@flyck/purchases";
import { View } from "nitro-ui-renderer";
import { Text } from "../../components/Text";
export const Route = createFileRoute("/_app/export")({
  component: function Export() {
    const entitlements = useEntitlements();
    return (
      <View>
        <Text>{`Export: pro=${entitlements.pro}`}</Text>
      </View>
    );
  },
});

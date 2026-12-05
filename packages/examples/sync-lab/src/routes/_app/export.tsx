import { createFileRoute } from "nitro-router";
import { useEntitlements } from "nitro-router/purchases";
import { Text, View } from "nitro-ui-renderer";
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

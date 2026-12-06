import { useState } from "react";
import { createFileRoute } from "nitro-router";
import { purchases, useProducts } from "nitro-router/purchases";
import { View } from "nitro-ui-renderer";
import { Text } from "../components/Text";
import { Button } from "../components/Button";
import { useCoinBalance } from "../purchases";
export const Route = createFileRoute("/paywall")({
  validateSearch: (search: Record<string, unknown>) => ({
    purchaseRedirect: typeof search.purchaseRedirect === "string" ? search.purchaseRedirect : undefined,
    purchaseEntitlement: typeof search.purchaseEntitlement === "string" ? search.purchaseEntitlement : undefined,
  }),
  component: function Paywall() {
    const products = useProducts(["pro_yearly", "pro_lifetime", "coins"]);
    const coins = useCoinBalance();
    const [message, setMessage] = useState("");
    const [busy, setBusy] = useState(false);
    const run = (work: () => Promise<unknown>) => {
      if (busy) return;
      setBusy(true);
      void work()
        .then(
          (result) => setMessage(typeof result === "string" ? result : "Done"),
          () => setMessage("Purchase could not complete"),
        )
        .finally(() => setBusy(false));
    };
    return (
      <View>
        <Text>Pro export</Text>
        <Text>
          {products.loading
            ? "Loading products"
            : products.error
              ? "Store unavailable"
              : products.products.map((product) => `${product.title}: ${product.price}`).join(" / ")}
        </Text>
        <Button label="Buy Pro yearly" onPress={() => run(() => purchases.buy("pro_yearly"))} />
        <Button label="Buy Pro lifetime" onPress={() => run(() => purchases.buy("pro_lifetime"))} />
        <Text>{`Coins: ${coins}`}</Text>
        <Button label="Buy 100 coins" onPress={() => run(() => purchases.buy("coins"))} />
        <Button label="Restore purchases" onPress={() => run(() => purchases.restore())} />
        <Button label="Manage subscriptions" onPress={() => run(() => purchases.manageSubscriptions())} />
        <Text>{message}</Text>
      </View>
    );
  },
});

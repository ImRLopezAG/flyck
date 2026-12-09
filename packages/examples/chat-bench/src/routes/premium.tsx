import { useT } from "@flyck/i18n";
import { purchases, useEntitlements, useProducts } from "@flyck/purchases";
import { createFileRoute } from "flyck";
import { Button, Form, ListItem, ProgressView, Section, toast } from "@flyck/ui";
import { ScrollView, ScrollViewContent, View } from "nitro-ui-renderer";
import { useState } from "react";
import { signedIn } from "../app/guard";

// The Premium sheet, opened from You › Subscriptions: the subscription from the store (StoreKit 2
// on iOS, with Premium.storekit for testing in Xcode; Play Billing on Android), buy, restore and
// manage. Without a store, as on an emulator with no Play test track, it says so.
export const Route = createFileRoute("/premium")({
  middleware: [signedIn],
  // Off, the sheet is not found, deep links included.
  flag: "premium",
  presentation: "sheet",
  sheet: { detents: ["medium", "large"], grabber: true },
  screen: ({ t }) => ({ title: t("Premium") }),
  component: function Premium() {
    const t = useT();
    const { products, loading, error } = useProducts(["premium_monthly"]);
    const { premium } = useEntitlements();
    const [busy, setBusy] = useState(false);
    const product = products[0];
    const buy = () => {
      setBusy(true);
      purchases.buy("premium_monthly").then(
        (status) => {
          setBusy(false);
          if (status === "purchased") toast.success({ title: t("Welcome to Premium") });
          if (status === "pending") toast({ title: t("Waiting for approval") });
        },
        () => {
          setBusy(false);
          toast.error({ title: t("The purchase did not go through") });
        },
      );
    };
    return (
      <ScrollView>
        <ScrollViewContent>
          <Form>
            <Section header={t("Flyck Chat Premium")} footer={t("Billed monthly. Cancel any time.")}>
              <ListItem title={t("Custom chat themes")} icon={{ ios: "paintpalette" }} />
              <ListItem title={t("Larger uploads")} icon={{ ios: "icloud.and.arrow.up" }} />
              <ListItem title={t("More chat lists")} icon={{ ios: "list.bullet" }} />
            </Section>
            <Section>
              {premium ? (
                <ListItem title={t("You have Premium")} icon={{ ios: "checkmark.seal.fill" }} />
              ) : loading ? (
                <View layout={{ padding: 12, alignItems: "center" }}>
                  <ProgressView />
                </View>
              ) : product === undefined ? (
                <ListItem
                  title={t("The store is not available")}
                  subtitle={
                    error === undefined
                      ? t("No subscription is offered on this device.")
                      : t("Check your connection and your store account.")
                  }
                  dimmed
                />
              ) : (
                <ListItem title={product.title} subtitle={product.description} trailing={product.price} />
              )}
            </Section>
            <View layout={{ paddingHorizontal: 20, paddingVertical: 8, gap: 10 }}>
              {premium ? (
                <Button
                  title={t("Manage subscription")}
                  layout={{ alignSelf: "stretch" }}
                  onPress={() => void purchases.manageSubscriptions()}
                />
              ) : (
                <Button
                  title={busy ? t("Opening the store…") : t("Subscribe")}
                  ios={{ variant: "prominent", size: "large" }}
                  android={{ variant: "filled" }}
                  disabled={busy || product === undefined}
                  layout={{ alignSelf: "stretch" }}
                  onPress={buy}
                />
              )}
              <Button
                title={t("Restore purchases")}
                ios={{ variant: "plain" }}
                android={{ variant: "text" }}
                layout={{ alignSelf: "stretch" }}
                onPress={() =>
                  void purchases.restore().then(
                    () => toast.success({ title: t("Purchases restored") }),
                    () => toast.error({ title: t("Could not restore purchases") }),
                  )
                }
              />
            </View>
          </Form>
        </ScrollViewContent>
      </ScrollView>
    );
  },
});

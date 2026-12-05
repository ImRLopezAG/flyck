// notifications-routing — begin
import { useState } from "react";
import { createFileRoute, useRouter } from "nitro-router";
import { schedule } from "nitro-router/notifications";
import { toast } from "nitro-router/ui";
import { Text } from "../components/Text";
import { Button } from "../components/Button";
import { Screen } from "../components/Screen";

// Device checks for toasts and notification routing. `myapp://toast-lab` opens it; this route
// shows foreground notifications as toasts.
export const Route = createFileRoute("/toast-lab")({
  screen: { title: "Toast lab" },
  notification: { foreground: () => "toast" },
  component: function ToastLab() {
    const router = useRouter();
    const [count, setCount] = useState(0);
    return (
      <Screen>
        <Text>{`toasts shown: ${count}`}</Text>
        <Button
          label="Top toast"
          onPress={() => (toast({ title: "Saved", description: "Top overlay" }), setCount(count + 1))}
        />
        <Button
          label="Sheet, then a toast"
          onPress={() => {
            void router.navigate({ to: "/a/share" });
            setTimeout(() => toast({ title: "Above the sheet" }), 1000);
          }}
        />
        <Button
          label="Centre toast"
          onPress={() => toast({ title: "Centred", description: "Middle of the screen", position: "center" })}
        />
        <Button
          label="Bottom two-line overlay toast"
          onPress={() =>
            toast({
              title: "Upload finished",
              description: "Three photos were added to the shared album and are now visible to everyone in it.",
              position: "bottom",
            })
          }
        />
        <Button
          label="Bottom colour-only (Snackbar on Android)"
          onPress={() =>
            toast({
              title: "Archived",
              position: "bottom",
              style: { backgroundColor: "#1b5e20" },
              action: { label: "Undo", onPress: () => toast.success("Restored") },
            })
          }
        />
        <Button
          label="Success / error / warning"
          onPress={() => (toast.success("Saved"), toast.error("Failed"), toast.warning("Careful"))}
        />
        <Button
          label="Four toasts (maxVisible 3)"
          onPress={() => ["1", "2", "3", "4"].forEach((n) => toast({ title: `Toast ${n}`, duration: 3000 }))}
        />
        <Button label="Custom message variant" onPress={() => toast.variant("message", { from: "Ana" })} />
        <Button
          label="Custom tree"
          onPress={() =>
            toast.custom(({ dismiss }) => <Button label="Custom: tap to close" onPress={dismiss} />, {
              position: "center",
              duration: "infinite",
            })
          }
        />
        <Button
          label="Toast with a target"
          onPress={() => toast({ title: "Open the compose sheet", to: "/compose" })}
        />
        <Button
          label="Navigate home with a toast"
          onPress={() =>
            void router.navigate({
              to: "/",
              toast: {
                title: "Back home",
                action: { label: "Return", onPress: () => void router.navigate({ to: "/toast-lab" }) },
              },
            })
          }
        />
        <Button
          label="Notification in 5 s, opens /toast-lab"
          onPress={() =>
            void schedule({ title: "Toast lab", body: "Tap to open", to: "/toast-lab", trigger: { seconds: 5 } })
          }
        />
      </Screen>
    );
  },
});
// notifications-routing — end

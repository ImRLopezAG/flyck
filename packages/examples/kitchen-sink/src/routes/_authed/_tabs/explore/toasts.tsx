import { createFileRoute, useRouter } from "nitro-router";
import { Button, toast, VStack } from "nitro-router/ui";
import { Screen } from "../../../../components/Screen";

export const Route = createFileRoute("/_authed/_tabs/explore/toasts")({
  screen: { title: "Toasts" },
  component: function Toasts() {
    const router = useRouter();
    return (
      <Screen>
        <VStack spacing={12}>
          <Button title="Simple" onPress={() => void toast({ title: "Saved", description: "Your note is safe." })} />
          <Button
            title="Success, error, warning"
            onPress={() => {
              toast.success("Synced");
              toast.error("Upload failed");
              toast.warning("Low storage");
            }}
          />
          <Button
            title="Bottom, with an action"
            onPress={() =>
              void toast({
                title: "Note archived",
                position: "bottom",
                action: { label: "Undo", onPress: () => void toast.success("Restored") },
              })
            }
          />
          <Button
            title="Tap to open a note"
            onPress={() => void toast({ title: "Note 42 updated", to: "/notes/$id", params: { id: "42" } })}
          />
          <Button
            title="Navigate with a toast"
            onPress={() => void router.navigate({ to: "/notes", toast: { title: "Welcome back to your notes" } })}
          />
        </VStack>
      </Screen>
    );
  },
});

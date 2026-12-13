import { Button, toast, VStack } from "@flyck/ui";

export function ToastDemo() {
  return (
    <VStack spacing={12}>
      <Button title="Show a toast" onPress={() => void toast({ title: "Saved", description: "Your note is saved." })} />
      <Button title="Success" onPress={() => void toast.success("Synced")} />
      <Button title="Error" onPress={() => void toast.error({ title: "Could not sync" })} />
      <Button
        title="With an action"
        onPress={() =>
          void toast({ title: "Message deleted", position: "bottom", action: { label: "Undo", onPress: () => {} } })
        }
      />
    </VStack>
  );
}

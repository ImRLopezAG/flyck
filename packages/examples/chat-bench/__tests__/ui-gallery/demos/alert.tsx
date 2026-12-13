import { Alert, Button } from "@flyck/ui";

export function AlertDemo() {
  return (
    <Button
      title="Delete note"
      role="destructive"
      onPress={() =>
        void (async () => {
          const action = await Alert.show({
            title: "Delete note?",
            message: "This can't be undone.",
            actions: [
              { title: "Cancel", role: "cancel" },
              { title: "Delete", role: "destructive" },
            ],
          });
          if (action?.role === "destructive") console.log("deleted");
        })()
      }
    />
  );
}

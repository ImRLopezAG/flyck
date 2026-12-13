import { ActionSheet, Button } from "@flyck/ui";

export function ActionSheetDemo() {
  return (
    <Button
      title="Share note"
      onPress={() =>
        void (async () => {
          const action = await ActionSheet.show({
            title: "Share note",
            actions: [
              { title: "Copy link" },
              { title: "Export as PDF" },
              { title: "Delete", role: "destructive" },
              { title: "Cancel", role: "cancel" },
            ],
          });
          console.log(action?.title ?? "dismissed");
        })()
      }
    />
  );
}

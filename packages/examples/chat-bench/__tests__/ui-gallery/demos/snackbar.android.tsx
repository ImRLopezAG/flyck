import { Snackbar } from "@flyck/ui/android";
import { Button } from "@flyck/ui";

export function SnackbarDemo() {
  return (
    <Button
      title="Archive"
      onPress={() =>
        void (async () => {
          const result = await Snackbar.show({ message: "Chat archived", action: "Undo", duration: "long" });
          if (result === "action") console.log("undo");
        })()
      }
    />
  );
}

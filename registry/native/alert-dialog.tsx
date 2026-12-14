import { AlertDialog as NativeAlert } from "@flyck/ui";
import { Button, type ButtonProps } from "./button";

export type AlertDialogOptions = {
  title: string;
  description?: string;
  action: string;
  cancel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel?: () => void;
};

export async function showAlertDialog({
  title,
  description,
  action,
  cancel = "Cancel",
  destructive,
  onConfirm,
  onCancel,
}: AlertDialogOptions) {
  const result = await NativeAlert.show({
    title,
    message: description,
    actions: [
      { title: cancel, role: "cancel" },
      { title: action, role: destructive ? "destructive" : "normal" },
    ],
  });
  if (!result || result.role === "cancel") onCancel?.();
  else onConfirm();
}

export function AlertDialog({ options, ...trigger }: Omit<ButtonProps, "onPress"> & { options: AlertDialogOptions }) {
  return <Button {...trigger} onPress={() => void showAlertDialog(options)} />;
}

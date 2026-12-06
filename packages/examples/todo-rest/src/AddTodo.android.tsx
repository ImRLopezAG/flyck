import { useEffect, useRef, useState } from "react";
import { Button, ModalBottomSheet, TextField } from "nitro-router/ui";
import { FloatingActionButton } from "nitro-router/ui/android";
import { useSafeAreaInsets, View } from "nitro-ui-renderer";
import { isBlank } from "./logic";

// Android adds from the floating action button; the list has no row for it.
export function AddRow(_props: { onAdd: (title: string) => void; noun: string }) {
  return null;
}

/** The floating action button above the gesture bar, bottom right. It opens a sheet with one field and Save, as Google Tasks does. */
export function AddButton({ onAdd, noun }: { onAdd: (title: string) => void; noun: string }) {
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const field = useRef<{ focus(): boolean } | null>(null);
  // The keyboard comes up with the sheet.
  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => field.current?.focus(), 250);
    return () => clearTimeout(timer);
  }, [open]);
  const close = () => {
    setOpen(false);
    setText("");
  };
  const save = (title: string) => {
    if (!isBlank(title)) onAdd(title.trim());
    close();
  };
  return (
    <>
      <FloatingActionButton
        icon="ic_add"
        accessibilityLabel={`New ${noun}`}
        onPress={() => setOpen(true)}
        layout={{ position: "absolute", right: 16 + insets.right, bottom: 16 + insets.bottom }}
      />
      <ModalBottomSheet open={open} onDismiss={close}>
        <View layout={{ paddingHorizontal: 8 }}>
          <TextField
            // The field's ref is not in its prop types yet, though the field forwards it.
            {...({ ref: field } as object)}
            value={text}
            placeholder={`New ${noun}`}
            returnKeyType="done"
            autoCapitalize="sentences"
            borderless
            onChangeText={setText}
            onSubmit={save}
          />
          <View layout={{ flexDirection: "row", justifyContent: "flex-end", paddingBottom: 8 }}>
            <Button title="Save" android={{ variant: "text" }} disabled={isBlank(text)} onPress={() => save(text)} />
          </View>
        </View>
      </ModalBottomSheet>
    </>
  );
}

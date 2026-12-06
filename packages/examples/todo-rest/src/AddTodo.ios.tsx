import { useRef, useState } from "react";
import { TextField } from "nitro-router/ui";
import { isBlank, titleCase } from "./logic";

/** The text starts where a todo's title does: the row inset, the icon and the gap between them. */
const TITLE_INSET = 16 + 22 + 12;

/** The last row of the list: a borderless field that adds on Return and stays ready for the next one, as Reminders does. */
export function AddRow({ onAdd, noun }: { onAdd: (title: string) => void; noun: string }) {
  const [text, setText] = useState("");
  const field = useRef<{ focus(): boolean } | null>(null);
  return (
    <TextField
      // The field's ref is not in its prop types yet, though the field forwards it.
      {...({ ref: field } as object)}
      value={text}
      placeholder={`New ${titleCase(noun)}`}
      returnKeyType="done"
      autoCapitalize="sentences"
      layout={{ marginLeft: TITLE_INSET, minHeight: 52 }}
      onChangeText={setText}
      onSubmit={(submitted) => {
        // A blank line adds nothing and says nothing.
        if (!isBlank(submitted)) onAdd(submitted.trim());
        setText("");
        // Return resigns the field after this handler, so ask for focus again once it has.
        setTimeout(() => field.current?.focus(), 50);
      }}
    />
  );
}

// iOS adds from the row in the list; there is nothing to float over it.
export function AddButton(_props: { onAdd: (title: string) => void; noun: string }) {
  return null;
}

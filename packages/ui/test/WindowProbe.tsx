import { useRef, useState } from "react";
import { AdaptivePanes, Button, SnapView, TextField, VStack, type TextFieldHandle } from "../src/index";

export function WindowProbe() {
  const [open, setOpen] = useState(false);
  const [active, select] = useState<"primary" | "detail">("primary");
  const [focused, track] = useState<"primary" | "detail">();
  const primary = useRef<TextFieldHandle>(null);
  const detail = useRef<TextFieldHandle>(null);
  const [query, setQuery] = useState("");
  const [note, setNote] = useState("");
  return (
    <VStack>
      <Button title="Search" onPress={() => select("primary")} />
      <Button title="Note" onPress={() => select("detail")} />
      <AdaptivePanes
        active={active}
        focusTargets={{ primary, detail }}
        focused={focused}
        primary={
          <TextField
            label="Search"
            ref={primary}
            value={query}
            onChangeText={(value) => {
              track("primary");
              setQuery(value);
            }}
            onSubmit={() => track(undefined)}
          />
        }
        detail={
          <TextField
            label="Note"
            ref={detail}
            value={note}
            onChangeText={(value) => {
              track("detail");
              setNote(value);
            }}
            onSubmit={() => track(undefined)}
          />
        }
      />
      <SnapView distance={96} open={open} onOpenChange={setOpen}>
        <Button title="Slide" onPress={() => setOpen(!open)} />
      </SnapView>
      <Button title={open ? "Close" : "Open"} onPress={() => setOpen(!open)} />
    </VStack>
  );
}

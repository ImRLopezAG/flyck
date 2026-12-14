import { useLayoutEffect, useRef, useState } from "react";
import { Copy } from "./ai-common";
import { Button } from "./button";
import { Row, Stack } from "./layout";
import { Separator } from "./separator";

export interface CheckpointProps {
  id: string;
  label: string;
  onRestore: (id: string) => void;
}

export function Checkpoint(props: CheckpointProps) {
  if (
    ![props.id, props.label].every(
      (value) => typeof value === "string" && value.trim() && value.length <= 256 && !/[\p{Cc}\p{Cf}]/u.test(value),
    )
  ) {
    return <Copy>Invalid checkpoint</Copy>;
  }
  return <RestorePrompt key={JSON.stringify([props.id, props.label])} {...props} />;
}

function RestorePrompt({ id, label, onRestore }: CheckpointProps) {
  const [review, setReview] = useState<object>();
  const active = useRef<object | undefined>(undefined);
  useLayoutEffect(
    () => () => {
      active.current = undefined;
    },
    [],
  );
  function show(confirming: boolean) {
    active.current = confirming ? {} : undefined;
    setReview(active.current);
  }
  return (
    <Stack>
      <Separator />
      <Copy>{label}</Copy>
      {review ? (
        <>
          <Copy>{`Replace the current state with checkpoint ${id}?`}</Copy>
          <Row layout={{ flexWrap: "wrap" }}>
            <Button variant="outline" onPress={() => show(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              accessibilityLabel={`Confirm restore ${label}`}
              onPress={() => {
                if (active.current !== review) return;
                show(false);
                onRestore(id);
              }}
            >
              Confirm restore
            </Button>
          </Row>
        </>
      ) : (
        <Button variant="outline" accessibilityLabel={`Restore ${label}`} onPress={() => show(true)}>
          Restore
        </Button>
      )}
    </Stack>
  );
}

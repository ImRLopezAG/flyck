import { useLayoutEffect, useRef, useState } from "react";
import { Copy } from "./ai-common";
import { Button } from "./button";
import { Stack } from "./layout";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "./sheet";

export type ProposedCall = {
  /** Unique and immutable. The server must bind this ID to exactly these parameters and consume it once. */
  id: string;
  name: string;
  /** Complete, public, human-readable parameters. Never pass partial input here. */
  parameters: string;
  decision?: "approved" | "denied";
};

const safe = (value: string, max: number, multiline = false) =>
  typeof value === "string" &&
  value.length <= max &&
  value.trim() !== "" &&
  !/[\p{Cf}\p{Zl}\p{Zp}\p{Cc}]/u.test(multiline ? value.replace(/[\n\t]/g, "") : value);

export function Confirmation({
  call,
  onDecision,
}: {
  call: ProposedCall;
  onDecision: (id: string, approved: boolean) => void;
}) {
  const { id, name, parameters, decision } = call;
  const submitted = useRef(new Map<string, boolean>());
  const [review, setReview] = useState<object>();
  const active = useRef<object | undefined>(undefined);
  function show(open: boolean) {
    // A fresh token prevents a stale native event from deciding a later review.
    active.current = open ? {} : undefined;
    setReview(active.current);
  }
  const valid = safe(id, 256) && safe(name, 128) && safe(parameters, 8192, true);
  // Close on replacement, even if a producer incorrectly reuses the call ID.
  useLayoutEffect(() => {
    setReview(undefined);
    return () => {
      active.current = undefined;
    };
  }, [id, name, parameters, decision]);

  if (!valid) return <Copy>Cannot review an incomplete or unsafe request.</Copy>;
  if (decision || submitted.current.has(id)) {
    const approved = decision ? decision === "approved" : submitted.current.get(id);
    return <Copy>{`${name} · ${approved ? "Approved" : "Denied"}`}</Copy>;
  }

  function decide(approved: boolean) {
    if (!review || review !== active.current || submitted.current.has(id)) return;
    submitted.current.set(id, approved);
    show(false);
    onDecision(id, approved);
  }

  return (
    <Sheet open={!!review} onOpenChange={show}>
      <Button variant="outline" onPress={() => show(true)}>{`Review ${name}`}</Button>
      <SheetContent side="bottom">
        <SheetHeader>
          <SheetTitle>Review proposed action</SheetTitle>
          <Copy>{name}</Copy>
          <Copy muted>{`Request ${id}`}</Copy>
        </SheetHeader>
        <Stack layout={{ padding: 16 }}>
          <Copy muted>Parameters</Copy>
          <Copy>{parameters}</Copy>
          <Button variant="outline" onPress={() => decide(false)}>
            Deny
          </Button>
          <Button onPress={() => decide(true)}>Approve</Button>
        </Stack>
      </SheetContent>
    </Sheet>
  );
}

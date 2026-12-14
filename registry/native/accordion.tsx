import { createContext, useContext, useState, type ReactNode } from "react";
import { Collapsible } from "./collapsible";
import { Stack } from "./layout";
import { Separator } from "./separator";

export { CollapsibleTrigger as AccordionTrigger, CollapsibleContent as AccordionContent } from "./collapsible";

type Values<T> = { value?: T; defaultValue?: T; onValueChange?: (value: T) => void };
type Props = { children: ReactNode } & (
  | ({ type?: "single"; collapsible?: boolean } & Values<string>)
  | ({ type: "multiple" } & Values<string[]>)
);
const State = createContext<{ active: string[]; toggle: (value: string) => void } | null>(null);

export function Accordion(props: Props) {
  const [local, setLocal] = useState<string | string[]>(props.defaultValue ?? "");
  const current = props.value ?? local;
  const active = Array.isArray(current) ? current : current ? [current] : [];
  function toggle(value: string) {
    if (props.type === "multiple") {
      const next = active.includes(value) ? active.filter((id) => id !== value) : [...active, value];
      if (props.value === undefined) setLocal(next);
      props.onValueChange?.(next);
    } else {
      if (active.includes(value) && !props.collapsible) return;
      const next = active.includes(value) ? "" : value;
      if (props.value === undefined) setLocal(next);
      props.onValueChange?.(next);
    }
  }
  return (
    <State.Provider value={{ active, toggle }}>
      <Stack layout={{ gap: 0 }}>{props.children}</Stack>
    </State.Provider>
  );
}

export function AccordionItem({
  value,
  children,
  disabled,
}: {
  value: string;
  children: ReactNode;
  disabled?: boolean;
}) {
  const state = useContext(State);
  if (!state) throw new Error("Place AccordionItem inside Accordion");
  return (
    <Stack layout={{ gap: 0 }}>
      <Collapsible open={state.active.includes(value)} onOpenChange={() => state.toggle(value)} disabled={disabled}>
        {children}
      </Collapsible>
      <Separator />
    </Stack>
  );
}

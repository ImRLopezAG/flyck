import type { ReactNode } from "react";
import { Stack } from "./layout";
import { Content, Heading, type ContentProps, type Side } from "./overlay";

export { Overlay as Sheet, Trigger as SheetTrigger, Close as SheetClose } from "./overlay";

export function SheetContent({ side = "right", ...props }: ContentProps & { side?: Side }) {
  return <Content {...props} side={side} />;
}

export function SheetHeader({ children }: { children: ReactNode }) {
  return <Stack layout={{ gap: 6, padding: 16, paddingRight: 48 }}>{children}</Stack>;
}

export function SheetFooter({ children }: { children: ReactNode }) {
  return <Stack layout={{ marginTop: "auto", padding: 16 }}>{children}</Stack>;
}

export function SheetTitle({ children }: { children: string }) {
  return <Heading sheet>{children}</Heading>;
}

export function SheetDescription({ children }: { children: string }) {
  return (
    <Heading sheet description>
      {children}
    </Heading>
  );
}

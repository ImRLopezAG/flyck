import { useAdaptiveLayout } from "@flyck/ui";
import type { ReactNode } from "react";
import { Stack } from "./layout";
import { Content, Heading, type ContentProps } from "./overlay";

export { Overlay as Dialog, Trigger as DialogTrigger, Close as DialogClose } from "./overlay";

export function DialogContent(props: ContentProps) {
  return <Content {...props} />;
}

export function DialogHeader({ children }: { children: ReactNode }) {
  return <Stack layout={{ paddingHorizontal: 12 }}>{children}</Stack>;
}

export function DialogFooter({ children }: { children: ReactNode }) {
  const { expanded } = useAdaptiveLayout();
  return (
    <Stack
      layout={{ flexDirection: expanded ? "row" : "column-reverse", justifyContent: "flex-end", flexWrap: "wrap" }}
    >
      {children}
    </Stack>
  );
}

export function DialogTitle({ children }: { children: string }) {
  return <Heading>{children}</Heading>;
}

export function DialogDescription({ children }: { children: string }) {
  return <Heading description>{children}</Heading>;
}

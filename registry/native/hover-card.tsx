import type { ReactNode } from "react";
import { PopoverContent } from "./popover";

// A press opens the preview on touch devices.
export { Popover as HoverCard, PopoverTrigger as HoverCardTrigger, PopoverClose as HoverCardClose } from "./popover";
export function HoverCardContent({ children }: { children: ReactNode }) {
  return <PopoverContent width={256}>{children}</PopoverContent>;
}

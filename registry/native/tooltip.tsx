import type { ButtonProps } from "./button";
import { PopoverContent, PopoverTrigger } from "./popover";

export { Popover as Tooltip } from "./popover";
export function TooltipTrigger(props: ButtonProps) {
  return <PopoverTrigger variant="ghost" {...props} longPress />;
}
export function TooltipContent({ children }: { children: string }) {
  return (
    <PopoverContent hint width={192}>
      {children}
    </PopoverContent>
  );
}

import { SheetContent } from "./sheet";
import type { ContentProps } from "./overlay";

export {
  Sheet as Drawer,
  SheetTrigger as DrawerTrigger,
  SheetClose as DrawerClose,
  SheetTitle as DrawerTitle,
  SheetDescription as DrawerDescription,
  SheetHeader as DrawerHeader,
  SheetFooter as DrawerFooter,
} from "./sheet";

// Transient content uses native swipe dismissal. Navigation belongs in the router.
export function DrawerContent(props: ContentProps) {
  return <SheetContent {...props} side="bottom" />;
}

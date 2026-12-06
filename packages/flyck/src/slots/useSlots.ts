import { useContext, type ReactNode } from "react";
import { SlotOutletContext } from "../router/context";
import type { AnyFlyck } from "../router/createRouter";
import { useRouter } from "../router/hooks";

/** The named slots of the layout route `layoutId`, each rendered as its own native stack. */
export function useSlots(layoutId: string): Record<string, ReactNode> {
  const router = useRouter() as AnyFlyck;
  const render = useContext(SlotOutletContext);
  if (render === null) throw new Error("useSlots must be used inside flyck's app root.");
  const slots: Record<string, ReactNode> = {};
  for (const [name, slot] of Object.entries(router.slots)) {
    if (slot.layoutId === layoutId) slots[name] = render(name);
  }
  return slots;
}

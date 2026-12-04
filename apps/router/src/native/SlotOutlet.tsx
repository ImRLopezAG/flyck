import { NavigationIndependentTree } from "@react-navigation/core";
import { RouterContext } from "../router/context";
import type { AnyNitroRouter } from "../router/createRouter";
import { useRouter } from "../router/hooks";
import { OutletStack, SyncedContainer } from "./OutletStack";

/**
 * A named slot's own native stack: its router, its navigation container and its reconciler
 * over the slot's outlet. React Navigation allows one navigator per container, so the slot's
 * container is independent of the app's.
 */
export function SlotOutlet({ name }: { name: string }) {
  const router = useRouter() as AnyNitroRouter;
  const slot = router.slots[name];
  if (slot === undefined) throw new Error(`No slot named "${name}".`);
  return (
    <RouterContext.Provider value={slot.router}>
      <NavigationIndependentTree>
        <SyncedContainer layout={{ kind: "stack", outlet: name }} slot={name}>
          <OutletStack outlet={name} depth={slot.depth} />
        </SyncedContainer>
      </NavigationIndependentTree>
    </RouterContext.Provider>
  );
}

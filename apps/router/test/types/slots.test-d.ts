import type { ReactNode } from "react";
import { expectTypeOf, test } from "vite-plus/test";
import { useNavigate, type SlotElements } from "../../src/index";

// What the generated tree declares for `_authed/@player` with `queue.tsx` and `index.tsx`.
declare module "../../src/index" {
  interface RouteSlots {
    "/_authed": { player: "/" | "/queue" };
  }
}

test("navigate({ to, slot }) is typed against the slot's routes", () => {
  const navigate = useNavigate();
  void navigate({ to: "/queue", slot: "player" });
  // @ts-expect-error /notes is not a route of the player slot
  void navigate({ to: "/notes", slot: "player" });
  // @ts-expect-error there is no slot named sidebar
  void navigate({ to: "/queue", slot: "sidebar" });
});

test("a layout's useSlots returns an element per slot", () => {
  expectTypeOf<SlotElements<"/_authed">>().toEqualTypeOf<{ player: ReactNode }>();
  expectTypeOf<SlotElements<"/notes">>().toEqualTypeOf<{}>();
});

declare module "virtual:nitro-router/router-entry" {
  import type { AnyNitroRouter } from "../router/createRouter";

  export function getRouter(): AnyNitroRouter;
}

declare module "virtual:nitro-router/slots" {
  import type { SlotDefinition } from "../slots/slotRouter";

  export const slots: readonly SlotDefinition[];
}

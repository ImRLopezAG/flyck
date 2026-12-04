declare module "virtual:nitro-router/router-entry" {
  import type { AnyNitroRouter } from "../router/createRouter";

  export function getRouter(): AnyNitroRouter;
}

// Apps register their router type on `Register`, which the generated route tree declares:
//   declare module "nitro-router" { interface Register { router: ReturnType<typeof getRouter> } }
// The interface is router-core's, so links, hooks and middleware all read the same registration.
export type { Register, RegisteredRouter } from "@tanstack/router-core";

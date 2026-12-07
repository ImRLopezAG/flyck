import { contributeFooter, declareOptionKeys } from "../src/plugin/registry";
import type { BuildContext } from "../src/plugin/registry";
export function authMetadata(context: BuildContext) {
  contributeFooter(context, "@flyck/auth", () => ({
    imports: ["import type { RootAuth } from '@flyck/auth'"],
    register: { auth: "RootAuth<typeof rootRouteImport>" },
  }));
  declareOptionKeys(context, "@flyck/auth", { routeOptions: ["biometric"], rootOptions: ["auth", "biometric"] });
}

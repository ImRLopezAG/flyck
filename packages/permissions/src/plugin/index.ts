import "../cli/usageStrings";
import { contributeFooter, declareOptionKeys, injectRegistration, type BuildContext } from "flyck/plugin";
import { parsePermissions } from "./permissions";
export * from "./permissions";
export default function plugin(context: BuildContext, options?: unknown) {
  parsePermissions(options);
  declareOptionKeys(context, "@flyck/permissions", {
    routeOptions: ["permissions", "permissionComponent"],
    rootOptions: ["permissions", "permissionComponent"],
  });
  contributeFooter(context, "@flyck/permissions", () => ({
    imports: ['import "@flyck/permissions"', 'import "@flyck/permissions/register"'],
  }));
  return [injectRegistration(context, "@flyck/permissions")];
}

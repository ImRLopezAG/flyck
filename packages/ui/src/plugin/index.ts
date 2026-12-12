import type { Plugin } from "rolldown";
import {
  contributeFooter,
  declareOptionKeys,
  injectRegistration,
  type BuildContext,
  type InjectRegistrationOptions,
} from "flyck/plugin";
import { listPackageGuard } from "./listPackageGuard";
import { platformImportGuard } from "./platformImportGuard";
import { stripPlatformProps } from "./stripPlatformProps";

export { listPackageGuard, platformImportGuard, stripPlatformProps };

const PACKAGE = "@flyck/ui";

/**
 * `@flyck/ui`'s bundler plugin. flyck/plugin adds it for every app, since flyck ships with this
 * package, so it needs no app.json entry: it registers the toast options and `Register` key, loads
 * the package's registration before the router, and keeps platform-only controls out of the other
 * platform's bundle.
 */
export default function flyckUi(context: BuildContext, options: InjectRegistrationOptions = {}): Plugin[] {
  // `toast.variant` reads its names and props from `__root`'s `toast` config.
  contributeFooter(context, PACKAGE, () => ({
    imports: [`import '${PACKAGE}/register'`],
    register: { toastRoot: "typeof rootRouteImport" },
  }));
  declareOptionKeys(context, PACKAGE, { routeOptions: ["toast"], rootOptions: ["toast"] });
  const plugins = [injectRegistration(context, PACKAGE, options), listPackageGuard(context.root)];
  if (context.platform === "ios" || context.platform === "android") {
    plugins.push(stripPlatformProps(context.platform), platformImportGuard(context.root, context.platform));
  }
  return plugins;
}

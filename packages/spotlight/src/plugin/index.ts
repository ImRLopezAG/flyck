import type { Plugin } from "rolldown";
import {
  contributeFooter,
  declareOptionKeys,
  injectRegistration,
  type BuildContext,
  type InjectRegistrationOptions,
} from "flyck/plugin";

const PACKAGE = "@flyck/spotlight";

/**
 * `@flyck/spotlight`'s bundler plugin, listed in app.json as `@flyck/spotlight/plugin`. It types
 * the routes' `index` option, and loads the package's registration before the router so visited
 * pages are indexed.
 */
export default function flyckSpotlight(context: BuildContext, options: InjectRegistrationOptions = {}): Plugin[] {
  contributeFooter(context, PACKAGE, () => ({ imports: [`import '${PACKAGE}/register'`] }));
  declareOptionKeys(context, PACKAGE, { routeOptions: ["index"] });
  return [injectRegistration(context, PACKAGE, options)];
}

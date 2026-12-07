import type { Plugin } from "rolldown";
import { injectRegistration, type BuildContext, type InjectRegistrationOptions } from "flyck/plugin";

/**
 * `@flyck/splash`'s bundler plugin, listed in app.json as `@flyck/splash/plugin`. It loads the
 * package's registration before the router, so flyck's splash plays the `splash.intro.video`.
 */
export default function flyckSplash(context: BuildContext, options: InjectRegistrationOptions = {}): Plugin[] {
  return [injectRegistration(context, "@flyck/splash", options)];
}

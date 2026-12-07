import type { Plugin } from "rolldown";
import { injectRegistration, type BuildContext, type InjectRegistrationOptions } from "flyck/plugin";

/**
 * `@flyck/style`'s registration, which flyck/plugin adds for every app with no app.json entry. The
 * Tailwind and StyleX plugins stay separate entries, since an app picks one.
 */
export default function flyckStyle(context: BuildContext, options: InjectRegistrationOptions = {}): Plugin[] {
  return [injectRegistration(context, "@flyck/style", options)];
}

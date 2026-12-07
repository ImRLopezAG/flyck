import type { Plugin } from "rolldown";
import {
  contributeFooter,
  declareOptionKeys,
  injectRegistration,
  readRouterPluginEntry,
  resolveConventions,
  type BuildContext,
  type ConventionOptions,
} from "flyck/plugin";
import { flagsPlugin, FLAGS_REGISTER } from "./flags";

export { flagsFile, flagsPlugin, FLAGS, FLAGS_REGISTER } from "./flags";

const named = (value: unknown) => (typeof value === "string" && value !== "" ? value : undefined);

/**
 * The `@flyck/flags/plugin` bundler plugin. It takes no options: the declaration file comes from
 * flyck/plugin's `flagsEntry` and `srcDirectory`, detected as `src/flags.ts` when unset.
 */
export default function flyckFlags(context: BuildContext, input?: unknown): Plugin[] {
  if (input !== undefined && (typeof input !== "object" || input === null || Object.keys(input).length > 0)) {
    throw new Error("@flyck/flags/plugin takes no options; set `flagsEntry` on flyck/plugin.");
  }
  const app = readRouterPluginEntry(context.root) ?? {};
  const flagsEntry: string | false | undefined = app.flagsEntry === false ? false : named(app.flagsEntry);
  const conventions: ConventionOptions = { srcDirectory: named(app.srcDirectory), flagsEntry };
  contributeFooter(context, "@flyck/flags", (tree) => {
    const file = resolveConventions(context.root, conventions).flagsEntry();
    if (file === undefined) return undefined;
    return { imports: [`import type flags from '${tree.importPath(file)}'`], register: { flags: "typeof flags" } };
  });
  declareOptionKeys(context, "@flyck/flags", {
    routeOptions: ["flag", "variant"],
    rootOptions: ["flags", "flag", "variant"],
  });
  return [
    flagsPlugin(context.root, conventions),
    injectRegistration(context, "@flyck/flags", { module: FLAGS_REGISTER }),
  ];
}

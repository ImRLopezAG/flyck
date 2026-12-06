import { defineExtension } from "../extensions";
import { flagGate, ownVariantOptions, withVariant } from "./route";
import { installFlags, registerFlagDeclaration } from "./registry";
import { connectFlags } from "./connect";

defineExtension({
  name: "@flyck/flags",
  routeOptions: ["flag", "variant"],
  rootOptions: ["flags", "flag", "variant"],
  registerKeys: ["flags"],
  prepareRoute(options, root) {
    if (root && options?.flags !== undefined) installFlags(options.flags);
    return options;
  },
  ownOptions: ownVariantOptions,
  transformOptions: withVariant,
  gates: [{ phase: "pre", run: flagGate }],
  connect: (router, { slot }) => (slot === undefined ? connectFlags(router as never) : undefined),
  bootstrap: ({ flags }) => registerFlagDeclaration(flags),
});

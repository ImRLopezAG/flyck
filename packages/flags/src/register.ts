import { defineExtension } from "flyck/kit";
import { flagGate, ownVariantOptions, withVariant } from "./route";
import { installFlags } from "./registry";
import { connectFlags } from "./connect";

export { registerFlagDeclaration } from "./registry";

defineExtension({
  name: "@flyck/flags",
  devtools: { panels: ["Telemetry"] },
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
});

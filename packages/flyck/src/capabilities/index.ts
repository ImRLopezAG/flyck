import { Platform } from "nitro-ui-core";
import { defineExtension } from "../extensions/define";
import { reportStartupCapabilities } from "./gate";

export {
  defineCapability,
  getCapability,
  listCapabilities,
  provideNitroModule,
  type CapabilityDefinition,
} from "./define";
export { compareVersions, detectCapability, isCapabilitySupported, setInstalledVersions } from "./detect";
export { capabilityMessage } from "./warn";
export { capabilityTable } from "./table";
export { gateCapability, gateScreenOptions } from "./gate";

// Native behaviour the installed Nitro UI lacks is reported when the app's router connects.
defineExtension({
  name: "flyck:capabilities",
  connect: (_router, context) => {
    if (context.slot === undefined) reportStartupCapabilities(Platform.OS);
  },
});

export * from "./apply";
export * from "./contained";
export * from "./paths";
export * from "./plist";
export * from "./manifest";
export * from "./usageStrings";
export * from "./declaredUsageStrings";
export type { CliCommand, CliGenerator, CliModule, SetupStep, SetupResult } from "../cli/discover";
export { knownOwnedBlocks, type OwnedEntry } from "../cli/owned";

export { findEntitlements, findMainActivity, withMainActivityBlock } from "../cli/linking";
export { readAppEntry, readSetupOptions } from "../cli/entries";
export { pngPath } from "../plugin/icon";
export { provideNotificationIcon } from "./notificationIcon";
export { withAppDelegateBase } from "./appDelegate";
export { provideDeclaredUsageStrings } from "./declaredUsageStrings";
export { runSetup } from "../cli/setup";
export { parseOptions } from "../plugin/options";
export { readPluginEntry } from "../cli/splash";
/** `flyck add` and module discovery, so a feature package can test that it installs and registers. */
export { addFeature } from "../cli/add";
export { discoverModules } from "../cli/discover";

export { androidPackage, iosIdentity } from "../cli/links";

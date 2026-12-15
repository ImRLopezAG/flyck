import { getCapability, listCapabilities } from "./define";
import { isCapabilitySupported } from "./detect";
import { warnUnsupported } from "./warn";
import "./table";

/** Whether Flyck may use capability `id`; when it may not, warns once in development. */
export function gateCapability(id: string): boolean {
  if (isCapabilitySupported(id)) return true;
  const definition = getCapability(id);
  if (definition !== undefined) warnUnsupported(definition);
  return false;
}

/** Warns once that capability `id` is missing, for a call site that already found it missing. */
export function warnUnsupportedCapability(id: string): void {
  const definition = getCapability(id);
  if (definition !== undefined) warnUnsupported(definition);
}

/**
 * Screen options with every option the installed Nitro UI can't show left out, each warning once.
 * A `fullScreen` presentation becomes a modal.
 */
export function gateScreenOptions<T extends Record<string, unknown>>(options: T): T {
  let gated: Record<string, unknown> | undefined;
  for (const definition of listCapabilities()) {
    const keys = definition.options;
    if (keys === undefined || !keys.some((key) => options[key] !== undefined)) continue;
    if (isCapabilitySupported(definition.id)) continue;
    warnUnsupported(definition);
    gated ??= { ...options };
    for (const key of keys) delete gated[key];
  }
  // Stock tabs stringify badges. An empty badge is the dot, while true would display “true”.
  if (options.tabBarBadge === true && !isCapabilitySupported("tabBarOptions")) {
    gated ??= { ...options };
    gated.tabBarBadge = "";
  }
  if (typeof options.headerTitle === "string" && !isCapabilitySupported("headerItems")) {
    gated ??= { ...options };
    gated.title = options.headerTitle;
  }
  if (options.presentation === "fullScreen" && !gateCapability("fullScreen")) {
    gated ??= { ...options };
    gated.presentation = "modal";
  }
  return (gated ?? options) as T;
}

/** Reports native behaviour with no option to watch, such as the Reduce Motion fade, once per platform. */
export function reportStartupCapabilities(platform: string): void {
  for (const definition of listCapabilities()) {
    if (definition.startup !== true) continue;
    if (definition.platforms !== undefined && !definition.platforms.includes(platform as "ios" | "android")) continue;
    gateCapability(definition.id);
  }
}
